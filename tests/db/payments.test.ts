import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type Stripe from 'stripe';
import { db, pool } from '@/db';
import { notifications, orderEmails, orders } from '@/db/schema';
import { OrderProblem } from '@/lib/order-store';
import { hostedPayment, reconcileSession } from '@/lib/payments';
import type { StoredOrder } from '@/lib/order-store';
import {
  createUser,
  LIVE_ENV,
  prepareTestDatabase,
  truncateAll,
  withEnv,
} from './support';

beforeAll(async () => {
  await prepareTestDatabase();
});
beforeEach(truncateAll);
afterAll(async () => {
  await pool.end();
});

/** A live order as Stripe would find it: bound to a session, terms accepted. */
async function liveOrder(overrides: Partial<typeof orders.$inferInsert> = {}) {
  const user = await createUser();
  const [order] = await db
    .insert(orders)
    .values({
      userId: user.id,
      orderNumber: `CBO-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      recipientName: 'Gemeente Voorbeeld',
      recipientAddress: 'Postbus 100\n5678 CD Voorbeeld',
      recipientCountry: 'NL',
      senderName: 'J. Jansen',
      senderAddress: 'Dorpsstraat 1\n1234 AB Amsterdam',
      senderCountry: 'NL',
      subject: 'Bezwaar',
      body: 'Ik maak bezwaar.',
      status: 'pending',
      shippingMethod: 'standard',
      priceCents: 149,
      checkoutMode: 'live',
      checkoutLocale: 'nl',
      termsAcceptedAt: new Date(),
      stripeSessionId: `cs_live_${crypto.randomUUID()}`,
      ...overrides,
    })
    .returning();
  return { order, user };
}

function session(order: StoredOrder, overrides: Record<string, unknown> = {}) {
  return {
    id: order.stripeSessionId,
    object: 'checkout.session',
    mode: 'payment',
    livemode: true,
    currency: 'eur',
    amount_total: order.priceCents,
    client_reference_id: order.id,
    metadata: { office_order_id: order.id },
    status: 'complete',
    payment_status: 'paid',
    ...overrides,
  } as unknown as Stripe.Checkout.Session;
}

describe('reconcileSession', () => {
  it('marks a paid session as paid, once', async () => {
    const { order, user } = await liveOrder();
    const paid = await reconcileSession(session(order), 'checkout.session.completed');

    expect(paid?.status).toBe('paid');
    expect(paid?.paidAt).toBeInstanceOf(Date);

    const [stored] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(stored.status).toBe('paid');

    const notices = await db.select().from(notifications).where(eq(notifications.userId, user.id));
    expect(notices.map((row) => row.kind)).toEqual(['order_paid']);

    const queued = await db.select().from(orderEmails);
    expect(queued.map((row) => row.kind)).toEqual(['paid']);

    // Stripe retries webhooks; a redelivery must not duplicate anything.
    await reconcileSession(session(order), 'checkout.session.completed');
    expect(await db.select().from(notifications)).toHaveLength(1);
    expect(await db.select().from(orderEmails)).toHaveLength(1);
  });

  it('keeps an unpaid completed session in processing', async () => {
    const { order } = await liveOrder();
    const result = await reconcileSession(
      session(order, { payment_status: 'unpaid' }),
      'checkout.session.completed',
    );

    expect(result?.status).toBe('processing');
    expect(result?.paidAt).toBeNull();
    expect(await db.select().from(orderEmails)).toHaveLength(0);
    expect(await db.select().from(notifications)).toHaveLength(0);
  });

  it('marks a failed asynchronous payment', async () => {
    const { order } = await liveOrder();
    const result = await reconcileSession(
      session(order, { payment_status: 'unpaid' }),
      'checkout.session.async_payment_failed',
    );

    expect(result?.status).toBe('failed');
    const notices = await db.select().from(notifications);
    expect(notices.map((row) => row.kind)).toEqual(['order_failed']);
    expect(await db.select().from(orderEmails)).toHaveLength(0);
  });

  it('distinguishes an expired session from a cancelled one', async () => {
    const expiredOrder = await liveOrder();
    const expired = await reconcileSession(
      session(expiredOrder.order, { status: 'expired', payment_status: 'unpaid' }),
      'checkout.session.expired',
    );
    expect(expired?.status).toBe('expired');

    const cancelledOrder = await liveOrder();
    const cancelled = await reconcileSession(
      session(cancelledOrder.order, { status: 'expired', payment_status: 'unpaid' }),
      'cancel',
    );
    expect(cancelled?.status).toBe('cancelled');
  });

  it('ignores a session that does not belong to the order', async () => {
    const { order } = await liveOrder();
    for (const wrong of [
      { amount_total: 1 },
      { currency: 'usd' },
      { client_reference_id: crypto.randomUUID() },
      { metadata: { office_order_id: order.id }, id: 'cs_other' },
      { livemode: false },
      { mode: 'subscription' },
    ]) {
      await expect(
        reconcileSession(session(order, wrong), 'checkout.session.completed'),
        JSON.stringify(wrong),
      ).rejects.toBeInstanceOf(OrderProblem);
    }
    const [stored] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(stored.status).toBe('pending');
    expect(stored.paidAt).toBeNull();
  });

  it('refuses to reconcile an order that was never bound to a session', async () => {
    const { order } = await liveOrder({ stripeSessionId: null });
    const error = await reconcileSession(
      session({ ...order, stripeSessionId: 'cs_unbound' }),
      'checkout.session.completed',
    ).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(OrderProblem);
    expect((error as OrderProblem).code).toBe('binding');
    expect((error as OrderProblem).status).toBe(503);
  });

  it('never touches a preview order', async () => {
    const { order } = await liveOrder({ checkoutMode: 'preview', status: 'test' });
    expect(await reconcileSession(session(order), 'checkout.session.completed')).toBeNull();
    const [stored] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(stored.status).toBe('test');
  });

  it('ignores an event without an order reference', async () => {
    expect(
      await reconcileSession(
        session(await liveOrder().then((row) => row.order), { metadata: {} }),
        'checkout.session.completed',
      ),
    ).toBeNull();
  });
});

describe('hostedPayment without a Stripe session yet', () => {
  it('cancels an unbound order locally', async () => {
    const { order } = await liveOrder({ stripeSessionId: null });
    await withEnv(LIVE_ENV, async () => {
      const result = await hostedPayment(order, 'cancel');
      expect(result.order.status).toBe('cancelled');
      expect(result.url).toBeUndefined();
    });
  });

  it('expires an unbound order after 23 hours instead of calling Stripe', async () => {
    const { order } = await liveOrder({
      stripeSessionId: null,
      createdAt: new Date(Date.now() - 24 * 3_600_000),
    });
    await withEnv(LIVE_ENV, async () => {
      const result = await hostedPayment(order, 'refresh');
      expect(result.order.status).toBe('expired');
    });
  });

  it('leaves a fresh pending order alone on refresh', async () => {
    const { order } = await liveOrder({ stripeSessionId: null });
    await withEnv(LIVE_ENV, async () => {
      const result = await hostedPayment(order, 'refresh');
      expect(result.order.status).toBe('pending');
    });
  });

  it('does nothing for an order that is already paid', async () => {
    const { order } = await liveOrder({ status: 'paid', paidAt: new Date() });
    const result = await hostedPayment(order, 'resume');
    expect(result.order.status).toBe('paid');
  });
});
