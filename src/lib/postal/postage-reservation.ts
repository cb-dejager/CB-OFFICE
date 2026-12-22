import { and, eq, exists, inArray, isNotNull, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { db } from "@/db";
import { orders, postalPostageJobs } from "@/db/schema";
import { verifyPostalPayment } from "@/lib/postal/stripe-paid-order";

/**
 * DISCONNECTED EXPERIMENT: no endpoint creates these jobs and no DHL call is
 * made. The account ID and Stripe client must come from trusted server config.
 * This is not an approved-upload-artifact check or a complete purchase worker.
 */
export async function reservePostageAttempt(jobId: string, stripe: Stripe, trustedAccountId: string): Promise<{ ok: true } | { ok: false; reason: "not_ready" | "payment_not_verified" | "unavailable" }> {
  try {
    const [row] = await db.select({ jobState: postalPostageJobs.state, jobSession: postalPostageJobs.stripeSessionId, orderId: orders.id, userId: orders.userId, status: orders.status, paidAt: orders.paidAt, paymentMethod: orders.paymentMethod, orderSession: orders.stripeSessionId, amount: orders.amountCents, currency: orders.currency })
      .from(postalPostageJobs).innerJoin(orders, eq(postalPostageJobs.orderId, orders.id))
      .where(eq(postalPostageJobs.id, jobId)).limit(1);
    if (!row || !row.userId || row.jobState !== "ready" || row.status !== "paid" || !row.paidAt || row.paymentMethod === "demo" || row.jobSession !== row.orderSession || row.currency.toLowerCase() !== "eur") return { ok: false, reason: "not_ready" };
    const evidence = await verifyPostalPayment(stripe, { accountId: trustedAccountId, orderId: row.orderId, userId: row.userId, checkoutSessionId: row.jobSession, amountCents: row.amount, currency: "eur" });
    if (!evidence.ok) return { ok: false, reason: "payment_not_verified" };
    // Recheck all local fields after the network call; the atomic state change
    // guarantees that concurrent workers cannot both reserve this row.
    const [claimed] = await db.update(postalPostageJobs).set({ state: "attempting", startedAt: new Date(), paymentIntentId: evidence.paymentIntentId, chargeId: evidence.chargeId })
      .where(and(
        eq(postalPostageJobs.id, jobId), eq(postalPostageJobs.state, "ready"), eq(postalPostageJobs.stripeSessionId, row.jobSession),
        exists(db.select({ id: orders.id }).from(orders).where(and(
          eq(orders.id, postalPostageJobs.orderId), eq(orders.id, row.orderId), eq(orders.userId, row.userId),
          eq(orders.status, "paid"), isNotNull(orders.paidAt), sql`${orders.paymentMethod} IS DISTINCT FROM 'demo'`,
          eq(orders.stripeSessionId, row.jobSession), eq(orders.amountCents, row.amount), eq(orders.currency, row.currency),
        ))),
      )).returning({ id: postalPostageJobs.id });
    return claimed ? { ok: true } : { ok: false, reason: "not_ready" };
  } catch {
    // In particular, uniqueness violations fail closed. Never auto-retry a DHL purchase.
    return { ok: false, reason: "unavailable" };
  }
}

/** Store the provider-issued cart identifier before any future checkout attempt. */
export async function recordPostageCart(jobId: string, providerCartId: string): Promise<boolean> {
  // Conservative subset of the provider's documented 1–18 character format.
  if (!/^[A-Za-z0-9._-]{1,18}$/.test(providerCartId)) return false;
  try {
    const [updated] = await db.update(postalPostageJobs).set({ state: "cart_ready", providerCartId, cartRecordedAt: new Date() })
      .where(and(eq(postalPostageJobs.id, jobId), eq(postalPostageJobs.state, "attempting"))).returning({ id: postalPostageJobs.id });
    return Boolean(updated);
  } catch { return false; }
}

/**
 * One-way database transition, rechecking Stripe and the order immediately
 * before a future purchase call. This prototype makes NO DHL call itself.
 */
export async function beginPostageCheckout(jobId: string, stripe: Stripe, trustedAccountId: string): Promise<boolean> {
  try {
    const [row] = await db.select({ jobState: postalPostageJobs.state, jobSession: postalPostageJobs.stripeSessionId, intent: postalPostageJobs.paymentIntentId, charge: postalPostageJobs.chargeId, cart: postalPostageJobs.providerCartId, orderId: orders.id, userId: orders.userId, status: orders.status, paidAt: orders.paidAt, paymentMethod: orders.paymentMethod, orderSession: orders.stripeSessionId, amount: orders.amountCents, currency: orders.currency })
      .from(postalPostageJobs).innerJoin(orders, eq(postalPostageJobs.orderId, orders.id)).where(eq(postalPostageJobs.id, jobId)).limit(1);
    if (!row || !row.userId || row.jobState !== "cart_ready" || !row.cart || !row.intent || !row.charge || row.status !== "paid" || !row.paidAt || row.paymentMethod === "demo" || row.jobSession !== row.orderSession || row.currency.toLowerCase() !== "eur") return false;
    const evidence = await verifyPostalPayment(stripe, { accountId: trustedAccountId, orderId: row.orderId, userId: row.userId, checkoutSessionId: row.jobSession, amountCents: row.amount, currency: "eur" });
    if (!evidence.ok || evidence.paymentIntentId !== row.intent || evidence.chargeId !== row.charge) return false;
    const [updated] = await db.update(postalPostageJobs).set({ state: "checkout_started", checkoutStartedAt: new Date() })
      .where(and(eq(postalPostageJobs.id, jobId), eq(postalPostageJobs.state, "cart_ready"), eq(postalPostageJobs.providerCartId, row.cart), eq(postalPostageJobs.stripeSessionId, row.jobSession), eq(postalPostageJobs.paymentIntentId, row.intent), eq(postalPostageJobs.chargeId, row.charge),
        exists(db.select({ id: orders.id }).from(orders).where(and(eq(orders.id, postalPostageJobs.orderId), eq(orders.id, row.orderId), eq(orders.userId, row.userId), eq(orders.status, "paid"), isNotNull(orders.paidAt), sql`${orders.paymentMethod} IS DISTINCT FROM 'demo'`, eq(orders.stripeSessionId, row.jobSession), eq(orders.amountCents, row.amount), eq(orders.currency, row.currency))))))
      .returning({ id: postalPostageJobs.id });
    return Boolean(updated);
  } catch { return false; }
}

/** Marks an uncertain purchase outcome for manual reconciliation, never retry. */
export async function flagPostageAttemptUnknown(jobId: string): Promise<boolean> {
  const [updated] = await db.update(postalPostageJobs).set({ state: "unknown", unknownAt: new Date() })
    .where(and(eq(postalPostageJobs.id, jobId), inArray(postalPostageJobs.state, ["attempting", "cart_ready", "checkout_started"]))).returning({ id: postalPostageJobs.id });
  return Boolean(updated);
}
