import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test, request as playwrightRequest } from "@playwright/test";
import type Stripe from "stripe";
import { db } from "../src/db";
import { orders, postalPostageJobs, users } from "../src/db/schema";
import { beginPostageCheckout, flagPostageAttemptUnknown, recordPostageCart, reservePostageAttempt } from "../src/lib/postal/postage-reservation";

const account = "acct_SyntheticOnly";
const uuidpart = () => randomUUID().replace(/-/g, "");
function fakeStripe(input: { orderId: string; userId: string; session: string; intent: string; charge: string; beforeReturn?: () => Promise<void>; paid?: boolean }): Stripe {
  const intent = { id: input.intent, object: "payment_intent", livemode: true, status: "succeeded", amount: 495, amount_received: 495, currency: "eur", transfer_data: null, on_behalf_of: null, application_fee_amount: null, latest_charge: { id: input.charge, object: "charge", livemode: true, paid: true, captured: true, refunded: false, disputed: false, amount_refunded: 0, amount: 495, amount_captured: 495, currency: "eur", payment_intent: input.intent } };
  return { accounts: { retrieve: async () => ({ id: account }) }, checkout: { sessions: { retrieve: async () => {
    if (input.beforeReturn) await input.beforeReturn();
    return { id: input.session, livemode: true, mode: "payment", status: "complete", payment_status: input.paid === false ? "unpaid" : "paid", amount_total: 495, currency: "eur", metadata: { kind: "postal_upload", orderId: input.orderId, userId: input.userId }, payment_intent: intent };
  } } } } as unknown as Stripe;
}
async function fixture() {
  const [user] = await db.insert(users).values({ email: `reservation-${randomUUID()}@example.invalid`, name: "Fixture", passwordHash: "not-a-real-login" }).returning();
  const session = `cs_live_${uuidpart()}`;
  const [order] = await db.insert(orders).values({ userId: user.id, carrier: "deutschepost", shippingMethod: "standard", amountCents: 495, currency: "EUR", status: "paid", paidAt: new Date(), paymentMethod: "card", stripeSessionId: session, snapshot: { title: "Fixture", sender: { name: "Sender", street: "Test 1", postalCode: "10115", city: "Berlin", country: "DE", email: "a@example.invalid", phone: "" }, recipient: { name: "Receiver", line1: "Test 2", line2: "Berlin" }, reference: "", subject: "", body: "Test", letterDate: "2026-01-01" } }).returning();
  const [job] = await db.insert(postalPostageJobs).values({ orderId: order.id, stripeSessionId: session }).returning();
  return { user, order, job, session, intent: `pi_${uuidpart()}`, charge: `ch_${uuidpart()}` };
}

test("reservation is atomic and an uncertain outcome is never automatically retried", async () => {
  const f = await fixture();
  try {
    const stripe = fakeStripe({ ...f, orderId: f.order.id, userId: f.user.id });
    const results = await Promise.all(Array.from({ length: 12 }, () => reservePostageAttempt(f.job.id, stripe, account)));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const [started] = await db.select().from(postalPostageJobs).where(eq(postalPostageJobs.id, f.job.id));
    expect(started).toMatchObject({ state: "attempting", paymentIntentId: f.intent, chargeId: f.charge });
    expect(started.startedAt).toBeTruthy();
    expect(await flagPostageAttemptUnknown(f.job.id)).toBe(true);
    expect(await flagPostageAttemptUnknown(f.job.id)).toBe(false);
    expect(await reservePostageAttempt(f.job.id, stripe, account)).toEqual({ ok: false, reason: "not_ready" });
    await expect(db.insert(postalPostageJobs).values({ orderId: f.order.id, stripeSessionId: f.session })).rejects.toThrow();
    await expect(db.update(postalPostageJobs).set({ state: "ready" }).where(eq(postalPostageJobs.id, f.job.id))).rejects.toThrow();
  } finally { await db.delete(users).where(eq(users.id, f.user.id)); }
});

test("unpaid, demo, and changes during Stripe verification are refused", async () => {
  const f = await fixture();
  try {
    const stripe = fakeStripe({ ...f, orderId: f.order.id, userId: f.user.id, paid: false });
    expect(await reservePostageAttempt(f.job.id, stripe, account)).toEqual({ ok: false, reason: "payment_not_verified" });
    await db.update(orders).set({ paymentMethod: "demo" }).where(eq(orders.id, f.order.id));
    expect(await reservePostageAttempt(f.job.id, stripe, account)).toEqual({ ok: false, reason: "not_ready" });
    await db.update(orders).set({ paymentMethod: "card" }).where(eq(orders.id, f.order.id));
    const racing = fakeStripe({ ...f, orderId: f.order.id, userId: f.user.id, beforeReturn: async () => { await db.update(orders).set({ status: "cancelled" }).where(eq(orders.id, f.order.id)); } });
    expect(await reservePostageAttempt(f.job.id, racing, account)).toEqual({ ok: false, reason: "not_ready" });
    const [job] = await db.select().from(postalPostageJobs).where(eq(postalPostageJobs.id, f.job.id));
    expect(job.state).toBe("ready");
  } finally { await db.delete(users).where(eq(users.id, f.user.id)); }
});

test("the same Stripe charge cannot reserve two jobs and deletion cascades", async () => {
  const a = await fixture();
  const b = await fixture();
  try {
    expect(await reservePostageAttempt(a.job.id, fakeStripe({ ...a, orderId: a.order.id, userId: a.user.id }), account)).toEqual({ ok: true });
    expect(await reservePostageAttempt(b.job.id, fakeStripe({ ...b, orderId: b.order.id, userId: b.user.id, intent: a.intent, charge: a.charge }), account)).toEqual({ ok: false, reason: "unavailable" });
    const [job] = await db.select().from(postalPostageJobs).where(eq(postalPostageJobs.id, b.job.id));
    expect(job.state).toBe("ready");
    await db.delete(users).where(eq(users.id, a.user.id));
    expect(await db.select().from(postalPostageJobs).where(eq(postalPostageJobs.id, a.job.id))).toHaveLength(0);
  } finally {
    await db.delete(users).where(eq(users.id, a.user.id));
    await db.delete(users).where(eq(users.id, b.user.id));
  }
});


test("a recorded cart is unique and checkout can be started only once", async () => {
  const a = await fixture();
  const b = await fixture();
  try {
    const stripeA = fakeStripe({ ...a, orderId: a.order.id, userId: a.user.id });
    const stripeB = fakeStripe({ ...b, orderId: b.order.id, userId: b.user.id });
    expect(await reservePostageAttempt(a.job.id, stripeA, account)).toEqual({ ok: true });
    expect(await reservePostageAttempt(b.job.id, stripeB, account)).toEqual({ ok: true });
    expect(await recordPostageCart(a.job.id, "bad&cart")).toBe(false);
    expect(await recordPostageCart(a.job.id, "cart-123")).toBe(true);
    expect(await recordPostageCart(a.job.id, "different")).toBe(false);
    expect(await recordPostageCart(b.job.id, "cart-123")).toBe(false);
    const results = await Promise.all(Array.from({ length: 10 }, () => beginPostageCheckout(a.job.id, stripeA, account)));
    expect(results.filter(Boolean)).toHaveLength(1);
    const [row] = await db.select().from(postalPostageJobs).where(eq(postalPostageJobs.id, a.job.id));
    expect(row).toMatchObject({ state: "checkout_started", providerCartId: "cart-123" });
    expect(row.cartRecordedAt).toBeTruthy();
    expect(row.checkoutStartedAt).toBeTruthy();
    expect(await flagPostageAttemptUnknown(a.job.id)).toBe(true);
    expect(await beginPostageCheckout(a.job.id, stripeA, account)).toBe(false);
    const [unknown] = await db.select().from(postalPostageJobs).where(eq(postalPostageJobs.id, a.job.id));
    expect(unknown).toMatchObject({ state: "unknown", providerCartId: "cart-123" });
    expect(unknown.checkoutStartedAt).toBeTruthy();
  } finally {
    await db.delete(users).where(eq(users.id, a.user.id));
    await db.delete(users).where(eq(users.id, b.user.id));
  }
});

test("checkout rechecks payment and refuses cancelled or changed orders", async () => {
  const f = await fixture();
  try {
    const stripe = fakeStripe({ ...f, orderId: f.order.id, userId: f.user.id });
    expect(await reservePostageAttempt(f.job.id, stripe, account)).toEqual({ ok: true });
    expect(await recordPostageCart(f.job.id, "cart-456")).toBe(true);
    expect(await beginPostageCheckout(f.job.id, fakeStripe({ ...f, orderId: f.order.id, userId: f.user.id, paid: false }), account)).toBe(false);
    const racing = fakeStripe({ ...f, orderId: f.order.id, userId: f.user.id, beforeReturn: async () => { await db.update(orders).set({ status: "cancelled" }).where(eq(orders.id, f.order.id)); } });
    expect(await beginPostageCheckout(f.job.id, racing, account)).toBe(false);
    const [job] = await db.select().from(postalPostageJobs).where(eq(postalPostageJobs.id, f.job.id));
    expect(job.state).toBe("cart_ready");
    expect(job.checkoutStartedAt).toBeNull();
  } finally { await db.delete(users).where(eq(users.id, f.user.id)); }
});

test("privacy export includes only the account owner's reservation records", async ({ request }) => {
  const f = await fixture();
  let firstId = ""; let secondId = "";
  const other = await playwrightRequest.newContext({ baseURL: "http://localhost:3000" });
  try {
    const one = await request.post("/api/auth/register", { data: { name: "Privacy Fixture", email: `privacy-${randomUUID()}@example.invalid`, password: randomUUID() } });
    expect(one.status()).toBe(201);
    firstId = (await one.json()).user.id;
    const two = await other.post("/api/auth/register", { data: { name: "Other Fixture", email: `privacy-${randomUUID()}@example.invalid`, password: randomUUID() } });
    expect(two.status()).toBe(201);
    secondId = (await two.json()).user.id;
    await db.update(orders).set({ userId: firstId }).where(eq(orders.id, f.order.id));
    const own = await request.get("/api/privacy/export");
    expect(own.status()).toBe(200);
    const ownData = await own.json();
    expect(ownData.postalPostageJobs).toHaveLength(1);
    expect(ownData.postalPostageJobs[0].id).toBe(f.job.id);
    const otherData = await (await other.get("/api/privacy/export")).json();
    expect(otherData.postalPostageJobs).toEqual([]);
  } finally {
    await other.dispose();
    if (firstId) await db.delete(users).where(eq(users.id, firstId));
    if (secondId) await db.delete(users).where(eq(users.id, secondId));
    await db.delete(users).where(eq(users.id, f.user.id));
  }
});

test("admin diagnostics is read-only, bounded and exposes no payment or provider references", async ({ request }) => {
  const ready = await fixture();
  const active = await fixture();
  const unknown = await fixture();
  try {
    const stripe = fakeStripe({ ...active, orderId: active.order.id, userId: active.user.id });
    const stripe2 = fakeStripe({ ...unknown, orderId: unknown.order.id, userId: unknown.user.id });
    expect((await reservePostageAttempt(active.job.id, stripe, account)).ok).toBe(true);
    expect((await reservePostageAttempt(unknown.job.id, stripe2, account)).ok).toBe(true);
    expect(await recordPostageCart(unknown.job.id, "private-cart")).toBe(true);
    expect(await flagPostageAttemptUnknown(unknown.job.id)).toBe(true);
    expect((await request.get("/api/admin/settings/postage-diagnostics")).status()).toBe(401);
    expect((await request.post("/api/admin/login", { data: { password: process.env.ADMIN_PASSWORD } })).status()).toBe(200);
    const response = await request.get("/api/admin/settings/postage-diagnostics");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const result = await response.json();
    expect(result.truncated).toBe(false);
    expect(result.items.map((item: { id: string }) => item.id)).not.toContain(ready.job.id);
    const selected = result.items.filter((item: { id: string }) => [active.job.id, unknown.job.id].includes(item.id));
    expect(selected.map((item: { state: string }) => item.state).sort()).toEqual(["attempting", "unknown"]);
    expect(Object.keys(selected[0]).sort()).toEqual(["cartRecordedAt", "checkoutStartedAt", "id", "orderId", "startedAt", "state", "unknownAt"]);
    expect(JSON.stringify(result)).not.toContain(active.session);
    expect(JSON.stringify(result)).not.toContain(active.charge);
    expect(JSON.stringify(result)).not.toContain("private-cart");
    const [after] = await db.select().from(postalPostageJobs).where(eq(postalPostageJobs.id, unknown.job.id));
    expect(after.state).toBe("unknown");
    expect(after.providerCartId).toBe("private-cart");
    expect((await request.post("/api/admin/settings/postage-diagnostics")).status()).toBe(405);
  } finally {
    for (const f of [ready, active, unknown]) await db.delete(users).where(eq(users.id, f.user.id));
  }
});

test("diagnostics truncates at 100 and indicates additional rows", async ({ request }) => {
  const f = await fixture();
  try {
    const rows = await db.insert(orders).values(Array.from({ length: 101 }, (_, i) => ({ userId: f.user.id, carrier: "deutschepost", shippingMethod: "standard", amountCents: 495, currency: "EUR", status: "paid", paymentMethod: "card", stripeSessionId: `cs_test_${randomUUID()}`, snapshot: f.order.snapshot, paidAt: new Date(), trackingCode: `${i}` }))).returning({ id: orders.id, session: orders.stripeSessionId });
    await db.insert(postalPostageJobs).values(rows.map((row) => ({ orderId: row.id, stripeSessionId: row.session!, state: "attempting", startedAt: new Date(), paymentIntentId: `pi_${randomUUID()}`, chargeId: `ch_${randomUUID()}` })));
    expect((await request.post("/api/admin/login", { data: { password: process.env.ADMIN_PASSWORD } })).status()).toBe(200);
    const data = await (await request.get("/api/admin/settings/postage-diagnostics")).json();
    expect(data.items).toHaveLength(100);
    expect(data.truncated).toBe(true);
  } finally { await db.delete(users).where(eq(users.id, f.user.id)); }
});

test("provider observation accepts only a recorded checkout or unknown cart and never changes the ledger", async ({ request }) => {
  const f = await fixture();
  try {
    expect((await request.post("/api/admin/settings/postage-observation", { data: { jobId: f.job.id } })).status()).toBe(401);
    expect((await request.post("/api/admin/login", { data: { password: process.env.ADMIN_PASSWORD } })).status()).toBe(200);
    const post = (data: object) => request.post("/api/admin/settings/postage-observation", { data });
    expect((await post({ jobId: f.job.id, cartId: "injected" })).status()).toBe(422);
    expect(await (await post({ jobId: f.job.id })).json()).toEqual({ ok: false, reason: "not_available" });
    const stripe = fakeStripe({ ...f, orderId: f.order.id, userId: f.user.id });
    expect((await reservePostageAttempt(f.job.id, stripe, account)).ok).toBe(true);
    expect(await recordPostageCart(f.job.id, "private-cart")).toBe(true);
    expect(await (await post({ jobId: f.job.id })).json()).toEqual({ ok: false, reason: "not_available" });
    expect(await flagPostageAttemptUnknown(f.job.id)).toBe(true);
    // The isolated test DB has no credentials, so no external request can run.
    const response = await post({ jobId: f.job.id });
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(await response.json()).toEqual({ ok: false, reason: "not_configured" });
    const [after] = await db.select().from(postalPostageJobs).where(eq(postalPostageJobs.id, f.job.id));
    expect(after.state).toBe("unknown");
    expect(after.providerCartId).toBe("private-cart");
    expect(after.checkoutStartedAt).toBeNull();
  } finally { await db.delete(users).where(eq(users.id, f.user.id)); }
});
