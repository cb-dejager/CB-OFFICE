import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { letters, notifications, orderEmails, orders, users } from '@/db/schema';
import { checkoutMode } from '@/lib/configuration';
import { isId } from '@/lib/office';
import { priceFor, printWarnings } from '@/lib/post';
import { previewPages } from '@/lib/printing';

export type StoredOrder = typeof orders.$inferSelect;
export type Customer = typeof users.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type OrderInput = {
  letterId?: unknown;
  requestKey?: unknown;
  revision?: unknown;
  locale?: unknown;
  termsAccepted?: unknown;
  shippingMethod?: unknown;
  method?: unknown;
  mode?: unknown;
};
export class OrderProblem extends Error {
  constructor(
    public code: string,
    public status: number,
    public orderId?: string,
  ) {
    super(code);
  }
}

export function customerOrder(order: StoredOrder) {
  const { stripeSessionId, requestKey, ...visible } = order;
  // The public record may reveal the payment state, never the hosted checkout session.
  void stripeSessionId;
  void requestKey;
  return visible;
}

export async function accountOrder(id: string, userId: string) {
  if (!isId(id)) return null;
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.userId, userId)))
    .limit(1);
  return row || null;
}

export async function recordMilestone(
  tx: Tx,
  order: StoredOrder,
  event: 'test' | 'paid' | 'printed' | 'sent' | 'failed' | 'expired' | 'cancelled',
) {
  if (!order.userId) return;
  const test = order.checkoutMode !== 'live';
  await tx.insert(notifications).values({
    userId: order.userId,
    kind: `order_${event}`,
    payload: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      test,
      trackingCode: event === 'sent' ? order.trackingCode : null,
    },
  });
  if (!test && (event === 'paid' || event === 'sent')) {
    // A paid snapshot never changes. Reflect its status only on the matching document revision.
    if (order.letterId && order.letterRevision) {
      await tx
        .update(letters)
        .set({ status: event })
        .where(
          and(
            eq(letters.userId, order.userId),
            eq(letters.id, order.letterId),
            sql`date_trunc('milliseconds', ${letters.updatedAt}) = ${order.letterRevision}::timestamptz`,
          ),
        );
    }
    await tx.insert(orderEmails).values({ orderId: order.id, kind: event }).onConflictDoNothing();
  }
}

/** Serialize creation per workspace, so even two tabs cannot start a second payment for an open revision. */
export async function reserveOrder(user: Customer, input: OrderInput) {
  const mode = checkoutMode(!!user.isDemo);
  if (mode === 'unavailable') throw new OrderProblem('unavailable', 503);
  if (!input || !isId(input.letterId)) throw new OrderProblem('letter', 400);
  if (input.mode !== mode && (mode !== 'preview' || input.mode !== undefined))
    throw new OrderProblem('mode-changed', 409);
  if (mode !== 'preview' && (input.termsAccepted !== true || !isId(input.requestKey) || !input.revision))
    throw new OrderProblem('confirmation', 422);
  if (input.requestKey !== undefined && !isId(input.requestKey)) throw new OrderProblem('request', 400);
  const requestKey = isId(input.requestKey) ? input.requestKey : randomUUID();
  const letterId = input.letterId;
  const shippingMethod = input.shippingMethod === 'registered' ? 'registered' : 'standard';
  if (input.shippingMethod && input.shippingMethod !== shippingMethod)
    throw new OrderProblem('shipping', 422);
  const locale = input.locale === 'de' ? 'de' : 'nl';
  const paymentMethod =
    typeof input.method === 'string' && ['iDEAL', 'PayPal', 'SEPA', 'Card'].includes(input.method)
      ? input.method
      : 'iDEAL';
  return db.transaction(async (tx) => {
    const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
    if (!owner) throw new OrderProblem('session', 401);
    const [previous] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.userId, user.id), eq(orders.requestKey, requestKey)))
      .limit(1);
    if (previous) {
      if (
        previous.letterId !== letterId ||
        previous.checkoutMode !== mode ||
        previous.shippingMethod !== shippingMethod ||
        (input.revision && previous.letterRevision !== input.revision)
      )
        throw new OrderProblem('conflict', 409);
      return previous;
    }
    const [letter] = await tx
      .select()
      .from(letters)
      .where(and(eq(letters.id, letterId), eq(letters.userId, user.id)))
      .for('share');
    if (!letter) throw new OrderProblem('letter', 404);
    const revision = letter.updatedAt.toISOString();
    if (input.revision && input.revision !== revision) throw new OrderProblem('revision', 409);
    const {
      recipientName,
      recipientAddress,
      recipientCountry,
      senderName,
      senderAddress,
      senderCountry,
      subject,
      body,
      kind,
      formFields,
    } = letter;
    if (
      !recipientName?.trim() ||
      !recipientAddress?.trim() ||
      !senderName?.trim() ||
      !senderAddress?.trim() ||
      !body?.trim() ||
      !recipientCountry ||
      !senderCountry ||
      !['NL', 'DE'].includes(recipientCountry) ||
      !['NL', 'DE'].includes(senderCountry)
    )
      throw new OrderProblem('address', 422);
    const warnings = printWarnings(letter);
    if (warnings.includes('placeholder')) throw new OrderProblem('placeholder', 422);
    if (mode !== 'preview') {
      if (warnings.length) throw new OrderProblem('address', 422);
      const [pending] = await tx
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.userId, user.id),
            eq(orders.letterId, letter.id),
            eq(orders.checkoutMode, mode),
            eq(orders.letterRevision, revision),
            inArray(
              orders.status,
              mode === 'live'
                ? ['pending', 'processing', 'paid', 'printed', 'sent']
                : ['pending', 'processing'],
            ),
          ),
        )
        .orderBy(desc(orders.createdAt))
        .limit(1);
      if (pending) {
        if (pending.paidAt) throw new OrderProblem('already-paid', 409, pending.id);
        if (pending.shippingMethod !== shippingMethod)
          throw new OrderProblem('open-payment', 409, pending.id);
        return pending;
      }
    }
    const pages = await previewPages(letter);
    const fields = {
      recipientName,
      recipientAddress,
      recipientCountry,
      senderName,
      senderAddress,
      senderCountry,
      subject,
      body,
      kind,
      formFields,
    };
    const [order] = await tx
      .insert(orders)
      .values({
        userId: user.id,
        letterId: letter.id,
        orderNumber: `CBO-${randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`,
        ...fields,
        shippingMethod,
        priceCents: priceFor(recipientCountry, shippingMethod, pages.length).cents,
        pageCount: pages.length,
        requestKey,
        checkoutMode: mode,
        checkoutLocale: locale,
        letterRevision: revision,
        status: mode === 'preview' ? 'test' : 'pending',
        termsAcceptedAt: input.termsAccepted === true ? new Date() : null,
        snapshot: {
          ...fields,
          locale: letter.locale,
          signature: letter.signature,
          test: mode !== 'live',
          method: mode === 'preview' ? paymentMethod : 'Stripe',
        },
      })
      .returning();
    if (mode === 'preview') await recordMilestone(tx, order, 'test');
    return order;
  });
}
