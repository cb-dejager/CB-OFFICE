import Stripe from 'stripe';
import { creditPurchase } from './credits';
import { archiveOrderLetter } from './shipping/archive-order';
import { ensureLabel } from './shipping/assign';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { orders } from '@/db/schema';
import { checkoutMode, officeOrigin } from './configuration';
import { isId } from './office';
import { postCarrier, routeName } from './post';
import { OrderProblem, recordMilestone, type StoredOrder } from './order-store';
import { syncSubscriptionEntitlement } from './inbox';

type StripeSession = Stripe.Checkout.Session;
type PaymentAction = 'resume' | 'refresh' | 'cancel';
const checkoutEvents = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'checkout.session.expired',
]);
const subscriptionEvents = new Set([
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
]);

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new OrderProblem('unavailable', 503);
  return new Stripe(key, { maxNetworkRetries: 1, timeout: 12000 });
}

// Private addresses, document titles, text and filenames do not belong in Checkout metadata.
export function sessionParams(order: StoredOrder, origin: string): Stripe.Checkout.SessionCreateParams {
  const detail = `${origin}/bestellingen/${order.id}`;
  return {
    mode: 'payment',
    locale: order.checkoutLocale,
    adaptive_pricing: { enabled: false },
    success_url: `${detail}?checkout=return`,
    cancel_url: `${detail}?checkout=back`,
    client_reference_id: order.id,
    metadata: { office_order_id: order.id },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'eur',
          unit_amount: order.priceCents!,
          product_data: {
            name: `CollaBrains Office · ${routeName(order.shippingMethod, order.checkoutLocale === 'de')}`,
            description: `${postCarrier(order.recipientCountry)} · ${order.orderNumber}`,
          },
        },
      },
    ],
    // Stripe dynamically offers only payment methods actually enabled for this merchant and currency.
  };
}

function matches(order: StoredOrder, session: StripeSession) {
  return (
    order.checkoutMode !== 'preview' &&
    session.livemode === (order.checkoutMode === 'live') &&
    session.object === 'checkout.session' &&
    !!session.id &&
    session.mode === 'payment' &&
    !!order.termsAcceptedAt &&
    session.currency === 'eur' &&
    !!order.priceCents &&
    session.amount_total === order.priceCents &&
    session.client_reference_id === order.id &&
    session.metadata?.office_order_id === order.id
  );
}

/** Shared by signed webhook events and authenticated session lookups. No URL parameter can mark an order as paid. */
export async function reconcileSession(session: StripeSession, event?: string) {
  const id = session.metadata?.office_order_id;
  if (!isId(id)) return null;
  return db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
    if (!order || order.checkoutMode === 'preview') return null;
    if (!order.stripeSessionId && order.status === 'pending') throw new OrderProblem('binding', 503);
    if (order.stripeSessionId !== session.id || !matches(order, session))
      throw new OrderProblem('session-mismatch', 409);
    if (order.status !== 'pending' && order.status !== 'processing') return order;
    let status: 'paid' | 'failed' | 'expired' | 'processing' | 'cancelled' | undefined;
    if (session.status === 'complete' && session.payment_status === 'paid') status = 'paid';
    else if (session.status === 'complete' && session.payment_status === 'unpaid')
      status = event === 'checkout.session.async_payment_failed' ? 'failed' : 'processing';
    else if (
      session.status === 'expired' &&
      session.payment_status === 'unpaid' &&
      order.status === 'pending'
    )
      status = event === 'cancel' ? 'cancelled' : 'expired';
    if (!status || status === order.status) return order;
    const now = new Date();
    const [changed] = await tx
      .update(orders)
      .set({ status, updatedAt: now, paidAt: status === 'paid' ? now : null })
      .where(eq(orders.id, id))
      .returning();
    if (status !== 'processing') await recordMilestone(tx, changed, status);
    return changed;
  });
}

export async function handleStripeCallback(rawBody: string, signature: string | null) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) throw new OrderProblem('webhook-unconfigured', 503);
  if (!signature) throw new OrderProblem('signature', 400);
  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    throw new OrderProblem('signature', 400);
  }
  if (subscriptionEvents.has(event.type)) {
    // Inbox-entitlement synchroniseren; onbekende klant ack't de webhook,
    // DB-fouten gooien → Stripe retried.
    await syncSubscriptionEntitlement(event.data.object as Stripe.Subscription);
    return null;
  }
  if (!checkoutEvents.has(event.type)) return null;
  const session = event.data.object as StripeSession;
  if (session.livemode !== event.livemode) throw new OrderProblem('session-mismatch', 409);
  // Een teegoed-pack voor "pdf ondertekenen" is geen bestelling: het schrijft
  // bij in het tegoed en raakt de orderstore niet aan. Vandaar de `kind`-check
  // vóór `reconcileSession`, dat een order verwacht.
  if (session.metadata?.kind === 'credits') {
    await creditPurchase(session);
    return null;
  }
  const order = await reconcileSession(session, event.type);
  if (order?.status === 'paid') await labelSafely(order.id);
  return order;
}

async function releaseUnbound(order: StoredOrder, status: 'expired' | 'cancelled') {
  return db.transaction(async (tx) => {
    const [saved] = await tx
      .update(orders)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(orders.id, order.id), eq(orders.status, 'pending'), isNull(orders.stripeSessionId)))
      .returning();
    if (!saved) throw new OrderProblem('conflict', 409);
    await recordMilestone(tx, saved, status);
    return saved;
  });
}

export async function hostedPayment(
  order: StoredOrder,
  action: PaymentAction,
  connect: () => Stripe = stripeClient,
): Promise<{ order: StoredOrder; url?: string }> {
  if (order.checkoutMode === 'preview' || !['pending', 'processing'].includes(order.status || ''))
    return { order };
  if (!order.stripeSessionId) {
    if (action === 'cancel') return { order: await releaseUnbound(order, 'cancelled') };
    if (Date.now() - order.createdAt.getTime() >= 23 * 3600_000)
      return { order: await releaseUnbound(order, 'expired') };
    if (action === 'refresh') return { order };
  }
  const origin = officeOrigin();
  if (order.checkoutMode !== checkoutMode() || !origin) throw new OrderProblem('unavailable', 503, order.id);
  const stripe = connect();
  let session: StripeSession;
  if (!order.stripeSessionId) {
    session = await stripe.checkout.sessions.create(sessionParams(order, origin), {
      idempotencyKey: `office-checkout-${order.id}`,
    });
    if (!matches(order, session)) throw new OrderProblem('session-mismatch', 409);
    const [bound] = await db
      .update(orders)
      .set({ stripeSessionId: session.id, updatedAt: new Date() })
      .where(and(eq(orders.id, order.id), eq(orders.status, 'pending'), isNull(orders.stripeSessionId)))
      .returning();
    if (!bound) {
      const [existing] = await db.select().from(orders).where(eq(orders.id, order.id));
      if (!existing || existing.stripeSessionId !== session.id) throw new OrderProblem('conflict', 409);
      return hostedPayment(existing, action, connect);
    }
    order = bound;
  } else {
    session = await stripe.checkout.sessions.retrieve(order.stripeSessionId);
    if (!matches(order, session) || session.id !== order.stripeSessionId)
      throw new OrderProblem('session-mismatch', 409);
  }
  if (session.status === 'open' && action === 'cancel') {
    // Only expire a still-open provider session. A concurrent payment must win.
    try {
      session = await stripe.checkout.sessions.expire(session.id);
    } catch {
      session = await stripe.checkout.sessions.retrieve(session.id);
    }
    if (session.status === 'open') throw new OrderProblem('conflict', 409);
  }
  if (session.status === 'open' && action === 'resume' && session.url && order.status === 'pending') {
    const url = new URL(session.url);
    if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com')
      throw new OrderProblem('unavailable', 503, order.id);
    return { order, url: session.url };
  }
  const updated = await reconcileSession(session, action);
  if (!updated) throw new OrderProblem('order', 404);
  return { order: updated };
}

/**
 * Barcode en verzendlabel horen bij een betaalde bestelling, maar mogen de
 * webhook nooit laten klappen: een tweede bezorging van Stripe zou dan opnieuw
 * een afboeking proberen. Een fout blijft zichtbaar in `orders.labelStatus`.
 */
export async function labelSafely(orderId: string) {
  let label = null;
  try {
    label = await ensureLabel(orderId);
  } catch (error) {
    console.error('[orders] label failed', orderId, error instanceof Error ? error.message : error);
  }
  // Dezelfde pdf die naar de printer gaat, gaat ook het persoonlijke archief in.
  try {
    await archiveOrderLetter(orderId);
  } catch (error) {
    console.error('[orders] archive failed', orderId, error instanceof Error ? error.message : error);
  }
  return label;
}
