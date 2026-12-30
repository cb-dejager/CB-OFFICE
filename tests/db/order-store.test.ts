import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import { notifications, orderEmails, orders } from '@/db/schema';
import { OrderProblem, reserveOrder } from '@/lib/order-store';
import {
  createLetter,
  createUser,
  LIVE_ENV,
  prepareTestDatabase,
  PREVIEW_ENV,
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

const key = () => crypto.randomUUID();

async function expectProblem(run: () => Promise<unknown>, code: string, status: number) {
  const error = await run().catch((thrown: unknown) => thrown);
  expect(error, `expected OrderProblem ${code}`).toBeInstanceOf(OrderProblem);
  expect((error as OrderProblem).code).toBe(code);
  expect((error as OrderProblem).status).toBe(status);
  return error as OrderProblem;
}

describe('reserveOrder in preview mode', () => {
  it('creates a test order, never a payable one', async () => {
    await withEnv(PREVIEW_ENV, async () => {
      const user = await createUser();
      const letter = await createLetter(user.id);

      const order = await reserveOrder(user, { letterId: letter.id, requestKey: key() });

      expect(order.checkoutMode).toBe('preview');
      expect(order.status).toBe('test');
      expect(order.paidAt).toBeNull();
      expect(order.priceCents).toBe(149);
      expect(order.pageCount).toBeGreaterThanOrEqual(1);
      expect(order.termsAcceptedAt).toBeNull();
      expect((order.snapshot as { test?: boolean }).test).toBe(true);
    });
  });

  it('records exactly one notification and queues no mail', async () => {
    await withEnv(PREVIEW_ENV, async () => {
      const user = await createUser();
      const letter = await createLetter(user.id);
      const order = await reserveOrder(user, { letterId: letter.id, requestKey: key() });

      const notices = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, user.id));
      expect(notices.map((row) => row.kind)).toEqual(['order_test']);
      expect(await db.select().from(orderEmails)).toHaveLength(0);
      expect(order.id).toBeTruthy();
    });
  });

  it('is idempotent for a repeated request key', async () => {
    await withEnv(PREVIEW_ENV, async () => {
      const user = await createUser();
      const letter = await createLetter(user.id);
      const requestKey = key();

      const first = await reserveOrder(user, { letterId: letter.id, requestKey });
      const second = await reserveOrder(user, { letterId: letter.id, requestKey });

      expect(second.id).toBe(first.id);
      expect(await db.select().from(orders)).toHaveLength(1);
    });
  });

  it('rejects a request key that is reused for another letter', async () => {
    await withEnv(PREVIEW_ENV, async () => {
      const user = await createUser();
      const first = await createLetter(user.id);
      const second = await createLetter(user.id, { title: 'Tweede brief' });
      const requestKey = key();

      await reserveOrder(user, { letterId: first.id, requestKey });
      await expectProblem(
        () => reserveOrder(user, { letterId: second.id, requestKey }),
        'conflict',
        409,
      );
    });
  });

  it('cannot order a letter of another account', async () => {
    await withEnv(PREVIEW_ENV, async () => {
      const owner = await createUser();
      const stranger = await createUser();
      const letter = await createLetter(owner.id);

      await expectProblem(
        () => reserveOrder(stranger, { letterId: letter.id, requestKey: key() }),
        'letter',
        404,
      );
    });
  });

  it('refuses an incomplete address and leftover placeholders', async () => {
    await withEnv(PREVIEW_ENV, async () => {
      const user = await createUser();
      const noAddress = await createLetter(user.id, { recipientAddress: '' });
      await expectProblem(
        () => reserveOrder(user, { letterId: noAddress.id, requestKey: key() }),
        'address',
        422,
      );

      const placeholder = await createLetter(user.id, { title: 'Met gat', body: 'Beste [Naam],' });
      await expectProblem(
        () => reserveOrder(user, { letterId: placeholder.id, requestKey: key() }),
        'placeholder',
        422,
      );
    });
  });
});

describe('reserveOrder in live mode', () => {
  it('requires terms, a request key and the current revision', async () => {
    await withEnv(LIVE_ENV, async () => {
      const user = await createUser();
      const letter = await createLetter(user.id);
      const revision = letter.updatedAt.toISOString();

      // The client has to echo the mode it saw (a deploy can flip it mid-session),
      // so this check runs before the terms check.
      await expectProblem(
        () => reserveOrder(user, { letterId: letter.id, requestKey: key(), revision }),
        'mode-changed',
        409,
      );
      await expectProblem(
        () => reserveOrder(user, { letterId: letter.id, requestKey: key(), revision, mode: 'live' }),
        'confirmation',
        422,
      );

      // A stale revision means the customer confirmed a document that has since
      // been edited; the payment must not proceed against the new text.
      await expectProblem(
        () =>
          reserveOrder(user, {
            letterId: letter.id,
            requestKey: key(),
            revision: new Date(0).toISOString(),
            mode: 'live',
            termsAccepted: true,
          }),
        'revision',
        409,
      );
    });
  });

  it('creates a pending live order that still needs payment', async () => {
    await withEnv(LIVE_ENV, async () => {
      const user = await createUser();
      const letter = await createLetter(user.id);

      const order = await reserveOrder(user, {
        letterId: letter.id,
        requestKey: key(),
        mode: 'live',
        revision: letter.updatedAt.toISOString(),
        termsAccepted: true,
        shippingMethod: 'registered',
      });

      expect(order.checkoutMode).toBe('live');
      expect(order.status).toBe('pending');
      expect(order.priceCents).toBe(399);
      expect(order.termsAcceptedAt).toBeInstanceOf(Date);
      expect((order.snapshot as { test?: boolean }).test).toBe(false);
      // Nothing is owed to the customer before the payment is confirmed.
      expect(await db.select().from(orderEmails)).toHaveLength(0);
      expect(await db.select().from(notifications)).toHaveLength(0);
    });
  });

  it('refuses a second payment for an order that is already paid', async () => {
    await withEnv(LIVE_ENV, async () => {
      const user = await createUser();
      const letter = await createLetter(user.id);
      const revision = letter.updatedAt.toISOString();
      const input = { letterId: letter.id, mode: 'live', termsAccepted: true, revision };

      const paid = await reserveOrder(user, { ...input, requestKey: key() });
      await db
        .update(orders)
        .set({ status: 'paid', paidAt: new Date() })
        .where(eq(orders.id, paid.id));

      const error = await expectProblem(
        () => reserveOrder(user, { ...input, requestKey: key() }),
        'already-paid',
        409,
      );
      expect(error.orderId).toBe(paid.id);
    });
  });

  it('refuses to open a second payment with a different shipping method', async () => {
    await withEnv(LIVE_ENV, async () => {
      const user = await createUser();
      const letter = await createLetter(user.id);
      const input = {
        letterId: letter.id,
        mode: 'live',
        termsAccepted: true,
        revision: letter.updatedAt.toISOString(),
      };

      const open = await reserveOrder(user, { ...input, requestKey: key() });
      const error = await expectProblem(
        () =>
          reserveOrder(user, {
            ...input,
            requestKey: key(),
            shippingMethod: 'registered',
          }),
        'open-payment',
        409,
      );
      expect(error.orderId).toBe(open.id);
    });
  });

  it('returns the open order instead of a duplicate for the same letter and revision', async () => {
    await withEnv(LIVE_ENV, async () => {
      const user = await createUser();
      const letter = await createLetter(user.id);
      const input = {
        letterId: letter.id,
        mode: 'live',
        termsAccepted: true,
        revision: letter.updatedAt.toISOString(),
      };

      const first = await reserveOrder(user, { ...input, requestKey: key() });
      const second = await reserveOrder(user, { ...input, requestKey: key() });

      expect(second.id).toBe(first.id);
      expect(await db.select().from(orders)).toHaveLength(1);
    });
  });

  it('is unavailable when the deployment is half configured', async () => {
    await withEnv({ ...LIVE_ENV, STRIPE_WEBHOOK_SECRET: '' }, async () => {
      const user = await createUser();
      const letter = await createLetter(user.id);

      await expectProblem(
        () =>
          reserveOrder(user, {
            letterId: letter.id,
            requestKey: key(),
            revision: letter.updatedAt.toISOString(),
            mode: 'live',
            termsAccepted: true,
          }),
        'unavailable',
        503,
      );
    });
  });

  it('never sends a demo account down the live path', async () => {
    await withEnv(LIVE_ENV, async () => {
      const user = await createUser({ isDemo: true });
      const letter = await createLetter(user.id);

      const order = await reserveOrder(user, { letterId: letter.id, requestKey: key() });
      expect(order.checkoutMode).toBe('preview');
      expect(order.status).toBe('test');
    });
  });
});
