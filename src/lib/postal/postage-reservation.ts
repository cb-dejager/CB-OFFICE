import { and, eq, exists, isNotNull, sql } from "drizzle-orm";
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
    if (!row || row.jobState !== "ready" || row.status !== "paid" || !row.paidAt || row.paymentMethod === "demo" || row.jobSession !== row.orderSession || row.currency.toLowerCase() !== "eur") return { ok: false, reason: "not_ready" };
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

/** Marks an uncertain purchase outcome for manual reconciliation, never retry. */
export async function flagPostageAttemptUnknown(jobId: string): Promise<boolean> {
  const [updated] = await db.update(postalPostageJobs).set({ state: "unknown", unknownAt: new Date() })
    .where(and(eq(postalPostageJobs.id, jobId), eq(postalPostageJobs.state, "attempting"))).returning({ id: postalPostageJobs.id });
  return Boolean(updated);
}
