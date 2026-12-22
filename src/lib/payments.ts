import Stripe from "stripe";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { guestOrderDrafts, letters, orderConfirmationOutbox, orders, stripeCreditGrants, users } from "@/db/schema";
import { createNotification } from "@/lib/notifications";
import { resolveOrderConfirmationRecipient } from "@/lib/order-confirmation-utils";
import { getResolvedSettings } from "@/lib/system-settings";
import type { OrderStatus, PlanType } from "@/lib/types";
import { UUID_RE } from "@/lib/validation";

/**
 * Stripe Checkout helpers (server-only). Payment methods: iDEAL, PayPal, SEPA Direct Debit and card.
 * iDEAL and SEPA are asynchronous, so order status is also synced by the webhook.
 * Dynamically resolves credentials from database settings before falling back to process.env.
 */

export async function resolveStripe(): Promise<Stripe | null> {
  const settings = await getResolvedSettings();
  if (!settings.stripeSecretKey) return null;
  // A loopback-only Stripe protocol stub is available solely to explicitly
  // enabled Playwright runs and only with its synthetic sentinel key. It cannot
  // redirect real or production credentials to a configurable host.
  if (process.env.NODE_ENV !== "production" &&
      process.env.RUN_LOCAL_STRIPE_CHECKOUT_E2E === "1" &&
      settings.stripeSecretKey === "sk_test_postai_local_only") {
    return new Stripe(settings.stripeSecretKey, { host: "127.0.0.1", port: 19431, protocol: "http", telemetry: false });
  }
  return new Stripe(settings.stripeSecretKey);
}

export async function applySubscriptionStatus(
  subscription: Stripe.Subscription,
): Promise<void> {
  const userId = subscription.metadata.userId;
  if (!userId) return;
  const [user] = await db
    .select({ stripeSubscriptionId: users.stripeSubscriptionId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (
    !user ||
    (user.stripeSubscriptionId && user.stripeSubscriptionId !== subscription.id)
  )
    return;

  const entitled =
    subscription.status === "active" || subscription.status === "trialing";
  await db
    .update(users)
    .set({
      stripeSubscriptionId: subscription.id,
      subscriptionStatus: subscription.status,
      plan: entitled ? "pro" : "free",
    })
    .where(eq(users.id, userId));
}

export type CheckoutOutcome =
  | {
      kind: "order";
      orderId: string;
      letterId: string | null;
      status: OrderStatus;
      demo: boolean;
    }
  | { kind: "pro" }
  | { kind: "email_credits"; credits: number; status: "paid" | "pending"; demo: boolean }
  | { kind: "unknown" };

type OrderPaymentBinding = {
  sessionId: string;
  userId?: string;
  guestSessionId?: string;
  locale?: "nl" | "de";
};

export async function markOrderPaid(
  orderId: string,
  paymentMethod: string | null,
  binding?: OrderPaymentBinding,
): Promise<void> {
  const now = new Date();
  const ownerFilter = binding?.guestSessionId
    ? eq(orders.guestSessionId, binding.guestSessionId)
    : binding?.userId
      ? eq(orders.userId, binding.userId)
      : undefined;
  if (binding && (!binding.sessionId || !ownerFilter)) return;
  const predicates = [eq(orders.id, orderId), inArray(orders.status, ["pending_payment", "failed"])];
  if (binding) predicates.push(eq(orders.stripeSessionId, binding.sessionId), ownerFilter!);
  const updated = await db.transaction(async (tx) => {
    const paid = await tx.update(orders)
      .set({ status: "paid", paidAt: now, paymentMethod: paymentMethod ?? undefined, updatedAt: now })
      .where(and(...predicates))
      .returning({
        letterId: orders.letterId,
        userId: orders.userId,
        guestSessionId: orders.guestSessionId,
        amountCents: orders.amountCents,
        snapshot: orders.snapshot,
      });
    if (paid[0] && paymentMethod !== "demo") {
      const [account] = paid[0].userId
        ? await tx.select({ email: users.email }).from(users).where(eq(users.id, paid[0].userId)).limit(1)
        : [];
      const purchaserEmail = resolveOrderConfirmationRecipient({
        userId: paid[0].userId,
        guestSessionId: paid[0].guestSessionId,
        accountEmail: account?.email,
        guestSenderEmail: paid[0].snapshot.sender.email,
      });
      if (!purchaserEmail) {
        throw new Error(`Paid order ${orderId} has no purchaser email for its confirmation`);
      }
      await tx.insert(orderConfirmationOutbox).values({
        orderId,
        recipientEmail: purchaserEmail,
        locale: binding?.locale ?? "nl",
      }).onConflictDoNothing();
    }
    if (paid[0]?.guestSessionId) {
      // The immutable encrypted order copy now owns the file; remove the
      // temporary encrypted upload after successful payment.
      await tx.delete(guestOrderDrafts).where(eq(guestOrderDrafts.guestSessionId, paid[0].guestSessionId));
    }
    return paid;
  });

  const paid = updated[0];
  if (!paid) {
    if (binding) {
      const [current] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
      // Money received for an order we will not fulfil must never go unnoticed.
      if (current?.status === "cancelled") console.error("[payments] payment received for a cancelled order; refund or restore it manually", orderId);
    }
    return;
  }
  if (paid.letterId) {
    await db.update(letters).set({ status: "ordered", updatedAt: now }).where(eq(letters.id, paid.letterId));
  }
  if (paid.userId) {
    await createNotification(paid.userId, "order_paid", {
      title: paid.snapshot.title,
      orderId,
      amountCents: paid.amountCents,
    });
  }
}

export async function markOrderFailed(
  orderId: string,
  sessionId: string,
  userId: string | null,
  guestSessionId?: string | null,
): Promise<void> {
  if (!orderId || !sessionId || (!userId && !guestSessionId)) return;
  const owner = guestSessionId ? eq(orders.guestSessionId, guestSessionId) : eq(orders.userId, userId!);
  const now = new Date();
  await db.transaction(async (tx) => {
    const [failed] = await tx.update(orders).set({ status: "failed", updatedAt: now }).where(and(
      eq(orders.id, orderId), owner, eq(orders.stripeSessionId, sessionId), eq(orders.status, "pending_payment"),
    )).returning({ letterId: orders.letterId });
    // Without this the letter would stay "ordered" and could never be sent again.
    if (failed?.letterId) await releaseLetter(tx, failed.letterId, now);
  });
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Makes an ordered letter orderable again, unless another order still claims it. */
async function releaseLetter(tx: Transaction, letterId: string, now: Date): Promise<void> {
  await tx.update(letters).set({ status: "ready", updatedAt: now }).where(and(
    eq(letters.id, letterId),
    eq(letters.status, "ordered"),
    sql`NOT EXISTS (SELECT 1 FROM ${orders} WHERE ${orders.letterId} = ${letterId} AND ${orders.status} IN ('pending_payment', 'paid', 'sent'))`,
  ));
}

/** Returns false when the order was no longer waiting for this payment. */
export async function markOrderCancelled(orderId: string, sessionId?: string): Promise<boolean> {
  const now = new Date();
  const predicates = [eq(orders.id, orderId), eq(orders.status, "pending_payment")];
  if (sessionId) predicates.push(eq(orders.stripeSessionId, sessionId));
  return db.transaction(async (tx) => {
    const [cancelled] = await tx.update(orders).set({ status: "cancelled", updatedAt: now })
      .where(and(...predicates)).returning({ letterId: orders.letterId });
    if (!cancelled) return false;
    if (cancelled.letterId) await releaseLetter(tx, cancelled.letterId, now);
    return true;
  });
}

type PendingOrder = { id: string; stripeSessionId: string | null };

export type PendingPaymentResult =
  | { state: "open"; url: string }
  | { state: "paid"; sessionId: string }
  /** The customer finished checkout with a method that settles later (e.g. SEPA). */
  | { state: "processing" }
  | { state: "cancelled" }
  | { state: "unknown" };

async function settleClosedSession(order: PendingOrder, session: Stripe.Checkout.Session): Promise<PendingPaymentResult> {
  if (session.payment_status === "paid") {
    await applyCheckoutSession(session);
    return { state: "paid", sessionId: session.id };
  }
  if (session.status === "expired") {
    await markOrderCancelled(order.id, session.id);
    return { state: "cancelled" };
  }
  return session.status === "complete" ? { state: "processing" } : { state: "unknown" };
}

/**
 * Finds out how to continue an unpaid order. Never creates a second Checkout
 * Session, so a customer can never be charged twice for one order.
 */
export async function resumePendingOrder(order: PendingOrder, stripe: Stripe | null): Promise<PendingPaymentResult> {
  if (!order.stripeSessionId) {
    // Checkout was interrupted before a payment page existed: nothing can be paid.
    return (await markOrderCancelled(order.id)) ? { state: "cancelled" } : { state: "unknown" };
  }
  if (!stripe) return { state: "unknown" };
  const session = await stripe.checkout.sessions.retrieve(order.stripeSessionId);
  if (session.metadata?.orderId !== order.id) return { state: "unknown" };
  if (session.status === "open" && session.url) return { state: "open", url: session.url };
  return settleClosedSession(order, session);
}

/**
 * Cancels an unpaid order. The payment page is closed at Stripe first, so a
 * cancelled order can no longer be paid in another tab.
 */
export async function cancelPendingOrder(order: PendingOrder, stripe: Stripe | null): Promise<PendingPaymentResult> {
  if (!order.stripeSessionId) {
    return (await markOrderCancelled(order.id)) ? { state: "cancelled" } : { state: "unknown" };
  }
  if (!stripe) return { state: "unknown" };
  let session = await stripe.checkout.sessions.retrieve(order.stripeSessionId);
  if (session.metadata?.orderId !== order.id) return { state: "unknown" };
  if (session.status === "open") {
    try {
      session = await stripe.checkout.sessions.expire(order.stripeSessionId);
    } catch {
      // It may have been paid or expired between both calls; ask again.
      session = await stripe.checkout.sessions.retrieve(order.stripeSessionId);
    }
  }
  return settleClosedSession(order, session);
}

export async function activatePro(userId: string): Promise<void> {
  await db.update(users).set({ plan: "pro" }).where(eq(users.id, userId));
}

export async function addEmailCredits(
  userId: string,
  count: number,
): Promise<void> {
  await db
    .update(users)
    .set({ emailCredits: sql`${users.emailCredits} + ${count}` })
    .where(eq(users.id, userId));
}

function paymentMethodOf(session: Stripe.Checkout.Session): string | null {
  return session.payment_method_types?.[0] ?? null;
}

/** Applies the state of a Checkout Session to our database. Idempotent. */
export async function applyCheckoutSession(
  session: Stripe.Checkout.Session,
): Promise<void> {
  if (session.mode === "subscription") {
    const userId = session.metadata?.userId;
    const subscriptionId =
      typeof session.subscription === "string"
        ? session.subscription
        : session.subscription?.id;
    if (userId && subscriptionId && session.status === "complete") {
      await db
        .update(users)
        .set({
          plan: "pro",
          stripeSubscriptionId: subscriptionId,
          subscriptionStatus: "active",
        })
        .where(eq(users.id, userId));
    }
    return;
  }

  if (session.metadata?.kind === "email_credits") {
    const userId = session.metadata.userId;
    const credits = Number(session.metadata.credits) || 0;
    if (!userId || credits <= 0 || session.payment_status !== "paid") return;
    await db.transaction(async (tx) => {
      const [grant] = await tx
        .insert(stripeCreditGrants)
        .values({ stripeSessionId: session.id, userId, credits })
        .onConflictDoNothing()
        .returning({ stripeSessionId: stripeCreditGrants.stripeSessionId });
      if (!grant) return;
      await tx
        .update(users)
        .set({ emailCredits: sql`${users.emailCredits} + ${credits}` })
        .where(eq(users.id, userId));
    });
    return;
  }

  const orderId = session.metadata?.orderId;
  const userId = session.metadata?.userId;
  const guestSessionId = session.metadata?.guestSessionId;
  if (!orderId || session.mode !== "payment" || session.metadata?.kind !== "letter") return;
  if (!guestSessionId && !userId) return;

  // Bind every order transition to the exact Checkout Session and owner recorded
  // before the browser receives its redirect URL. Signed metadata alone is not
  // enough if it is stale or inconsistent with a local order row.
  const owner = guestSessionId ? eq(orders.guestSessionId, guestSessionId) : eq(orders.userId, userId!);
  const [matchingOrder] = await db.select({ id: orders.id }).from(orders).where(and(
    eq(orders.id, orderId), owner, eq(orders.stripeSessionId, session.id),
  )).limit(1);
  if (!matchingOrder) return;

  const locale = session.metadata?.locale === "de" ? "de" : "nl";
  const binding: OrderPaymentBinding = guestSessionId
    ? { sessionId: session.id, guestSessionId, locale }
    : { sessionId: session.id, userId: userId!, locale };
  if (session.payment_status === "paid") {
    await markOrderPaid(orderId, paymentMethodOf(session), binding);
  } else if (session.status === "expired") {
    await markOrderCancelled(orderId, session.id);
  }
}

export async function getOrderOutcome(
  orderId: string,
  userId: string,
): Promise<CheckoutOutcome> {
  const [order] = await db
    .select({
      id: orders.id,
      status: orders.status,
      letterId: orders.letterId,
      paymentMethod: orders.paymentMethod,
    })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!order) return { kind: "unknown" };
  return {
    kind: "order",
    orderId: order.id,
    letterId: order.letterId,
    status: order.status as OrderStatus,
    demo: order.paymentMethod === "demo",
  };
}

/** Used by the success page: verifies the session with Stripe and syncs our database. */
export async function syncCheckoutSession(
  sessionId: string,
  userId: string,
): Promise<CheckoutOutcome> {
  const stripe = await resolveStripe();
  if (!stripe) return { kind: "unknown" };

  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if (session.metadata?.userId !== userId) return { kind: "unknown" };

  await applyCheckoutSession(session);

  if (session.mode === "subscription") {
    return session.status === "complete"
      ? { kind: "pro" }
      : { kind: "unknown" };
  }

  if (session.metadata?.kind === "email_credits") {
    const credits = Number(session.metadata.credits) || 0;
    if (credits <= 0 || session.status !== "complete") return { kind: "unknown" };
    return { kind: "email_credits", credits, status: session.payment_status === "paid" ? "paid" : "pending", demo: false };
  }

  const orderId = session.metadata?.orderId;
  if (!orderId) return { kind: "unknown" };
  return getOrderOutcome(orderId, userId);
}

/** One place decides what the return page after payment shows (page and API). */
export async function resolveCheckoutOutcome(
  params: { sessionId?: string | null; orderId?: string | null; plan?: string | null; credits?: string | null },
  user: { id: string; plan: PlanType },
): Promise<CheckoutOutcome> {
  try {
    if (params.sessionId) return await syncCheckoutSession(params.sessionId, user.id);
    if (params.orderId && UUID_RE.test(params.orderId)) return await getOrderOutcome(params.orderId, user.id);
    if (params.plan === "pro") return user.plan === "pro" ? { kind: "pro" } : { kind: "unknown" };
    // Without a payment session, credits only exist through the local example checkout.
    if (process.env.NODE_ENV !== "production" && /^(1|10)$/.test(params.credits ?? "")) {
      return { kind: "email_credits", credits: Number(params.credits), status: "paid", demo: true };
    }
  } catch (error) {
    console.error("[checkout] could not verify the payment outcome", error);
  }
  return { kind: "unknown" };
}
