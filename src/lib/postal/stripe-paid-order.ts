import type Stripe from "stripe";

/**
 * Experimental payment evidence check for future uploaded-letter orders.
 * This does not buy postage, enqueue work, mark an order paid, or establish that
 * the customer approved a print artifact. Callers must use trusted immutable
 * order data and a trusted server-configured CollaBrains Stripe account ID.
 */
export type ExpectedPostalPayment = {
  accountId: string;
  orderId: string;
  userId: string;
  checkoutSessionId: string;
  amountCents: number;
  currency: "eur";
};
export type PostalPaymentEvidence = { ok: true; sessionId: string; paymentIntentId: string; chargeId: string } | { ok: false; reason: "invalid_expected" | "stripe_unavailable" | "account_mismatch" | "session_mismatch" | "payment_mismatch" };

/**
 * Re-fetch from Stripe rather than trusting browser parameters or a webhook body.
 * A successful check is a point-in-time observation only: refunds/disputes can
 * occur later. It is not an idempotency mechanism or a safe DHL purchase worker.
 */
export async function verifyPostalPayment(stripe: Stripe, expected: ExpectedPostalPayment): Promise<PostalPaymentEvidence> {
  if (!/^acct_[A-Za-z0-9]+$/.test(expected.accountId) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expected.orderId) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expected.userId) || !/^cs_live_[A-Za-z0-9]+$/.test(expected.checkoutSessionId) || !Number.isSafeInteger(expected.amountCents) || expected.amountCents <= 0 || expected.currency !== "eur") return { ok: false, reason: "invalid_expected" };
  let account: Stripe.Account;
  let session: Stripe.Checkout.Session;
  try {
    account = await stripe.accounts.retrieve(null);
    if (account.id !== expected.accountId) return { ok: false, reason: "account_mismatch" };
    session = await stripe.checkout.sessions.retrieve(expected.checkoutSessionId, { expand: ["payment_intent.latest_charge"] });
  } catch { return { ok: false, reason: "stripe_unavailable" }; }
  if (session.id !== expected.checkoutSessionId || !session.livemode || session.mode !== "payment" || session.status !== "complete" || session.payment_status !== "paid" || session.amount_total !== expected.amountCents || session.currency !== expected.currency || session.metadata?.kind !== "postal_upload" || session.metadata?.orderId !== expected.orderId || session.metadata?.userId !== expected.userId) return { ok: false, reason: "session_mismatch" };
  const intent = session.payment_intent;
  if (!intent || typeof intent === "string" || intent.object !== "payment_intent" || !intent.livemode || intent.status !== "succeeded" || intent.amount !== expected.amountCents || intent.amount_received !== expected.amountCents || intent.currency !== expected.currency || intent.transfer_data != null || intent.on_behalf_of != null || (intent.application_fee_amount != null && intent.application_fee_amount !== 0)) return { ok: false, reason: "payment_mismatch" };
  const charge = intent.latest_charge;
  if (!charge || typeof charge === "string" || charge.object !== "charge" || !charge.livemode || !charge.paid || !charge.captured || charge.refunded || charge.disputed || charge.amount_refunded !== 0 || charge.amount !== expected.amountCents || charge.amount_captured !== expected.amountCents || charge.currency !== expected.currency || (typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id) !== intent.id) return { ok: false, reason: "payment_mismatch" };
  return { ok: true, sessionId: session.id, paymentIntentId: intent.id, chargeId: charge.id };
}
