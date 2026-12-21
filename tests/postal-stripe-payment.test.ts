import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { verifyPostalPayment } from "../src/lib/postal/stripe-paid-order";

const orderId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const expected = { accountId: "acct_ABC123", orderId, userId, checkoutSessionId: "cs_live_ABC123", amountCents: 495, currency: "eur" as const };
function data() {
  const charge = { id: "ch_testfixture", object: "charge", livemode: true, paid: true, captured: true, refunded: false, disputed: false, amount_refunded: 0, amount: 495, amount_captured: 495, currency: "eur", payment_intent: "pi_testfixture" };
  const intent = { id: "pi_testfixture", object: "payment_intent", livemode: true, status: "succeeded", amount: 495, amount_received: 495, currency: "eur", latest_charge: charge, transfer_data: null, on_behalf_of: null, application_fee_amount: null };
  return { id: expected.checkoutSessionId, livemode: true, mode: "payment", status: "complete", payment_status: "paid", amount_total: 495, currency: "eur", metadata: { kind: "postal_upload", orderId, userId }, payment_intent: intent };
}
function fake(session: unknown = data(), account = expected.accountId): Stripe {
  return { accounts: { retrieve: async (id: unknown) => { assert.equal(id, null); return { id: account }; } }, checkout: { sessions: { retrieve: async (id: string, params: unknown) => { assert.equal(id, expected.checkoutSessionId); assert.deepEqual(params, { expand: ["payment_intent.latest_charge"] }); return session; } } } } as unknown as Stripe;
}

test("accepts only a fresh provider lookup of a paid captured live postal order on the intended account", async () => {
  assert.deepEqual(await verifyPostalPayment(fake(), expected), { ok: true, sessionId: expected.checkoutSessionId, paymentIntentId: "pi_testfixture", chargeId: "ch_testfixture" });
  assert.deepEqual(await verifyPostalPayment(fake(undefined, "acct_OTHER"), expected), { ok: false, reason: "account_mismatch" });
  assert.deepEqual(await verifyPostalPayment(fake(), { ...expected, checkoutSessionId: "cs_test_ABC123" }), { ok: false, reason: "invalid_expected" });
});

test("refuses unpaid, mismatched, simulated, wrong-user and old-flow sessions", async () => {
  for (const patch of [{ payment_status: "unpaid" }, { status: "open" }, { livemode: false }, { amount_total: 494 }, { currency: "usd" }, { id: "cs_live_OTHER" }, { mode: "subscription" }, { metadata: { kind: "letter", orderId, userId } }, { metadata: { kind: "postal_upload", orderId, userId: "other" } }]) {
    assert.deepEqual(await verifyPostalPayment(fake({ ...data(), ...patch }), expected), { ok: false, reason: "session_mismatch" });
  }
});

test("refuses pending, refunded, disputed, mismatched and redirected payments", async () => {
  const session = data();
  for (const patch of [{ status: "processing" }, { amount_received: 0 }, { livemode: false }, { latest_charge: "ch_not_expanded" }, { transfer_data: { destination: "acct_OTHER" } }, { on_behalf_of: "acct_OTHER" }, { application_fee_amount: 10 }]) {
    assert.deepEqual(await verifyPostalPayment(fake({ ...session, payment_intent: { ...session.payment_intent, ...patch } }), expected), { ok: false, reason: "payment_mismatch" });
  }
  for (const patch of [{ refunded: true }, { amount_refunded: 1 }, { disputed: true }, { captured: false }, { amount_captured: 100 }, { payment_intent: "pi_other" }, { livemode: false }]) {
    const intent = session.payment_intent;
    assert.deepEqual(await verifyPostalPayment(fake({ ...session, payment_intent: { ...intent, latest_charge: { ...intent.latest_charge, ...patch } } }), expected), { ok: false, reason: "payment_mismatch" });
  }
});

test("provider errors fail closed without revealing their contents", async () => {
  const stripe = { accounts: { retrieve: async () => { throw new Error("private key or provider content"); } } } as unknown as Stripe;
  assert.deepEqual(await verifyPostalPayment(stripe, expected), { ok: false, reason: "stripe_unavailable" });
});
