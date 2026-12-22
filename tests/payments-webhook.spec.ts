import { createHash, randomBytes, randomUUID } from "node:crypto";
import Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { db } from "../src/db";
import { guestOrderDrafts, guestOrderSessions, notifications, orderConfirmationOutbox, orderDocuments, orders, stripeCreditGrants, users } from "../src/db/schema";
import { encryptDocumentBytes } from "../src/lib/secure-document";

const baseURL = "http://localhost:3000";
test.use({ baseURL });

const webhookSecret = process.env.RUN_LOCAL_STRIPE_WEBHOOK_E2E === "1"
  ? process.env.STRIPE_WEBHOOK_SECRET ?? ""
  : "";
const localDatabase = ["localhost", "127.0.0.1"].includes(
  new URL(process.env.DATABASE_URL ?? "postgresql://absent").hostname,
);

async function createSyntheticUser(request: APIRequestContext) {
  const email = `webhook-${randomUUID()}@example.invalid`;
  const response = await request.post("/api/auth/register", {
    data: { name: "Synthetic Webhook User", email, password: randomUUID() },
  });
  expect(response.status()).toBe(201);
  const body = await response.json();
  return { id: body.user.id as string, email };
}

async function createSyntheticOrder(userId: string, sessionId: string) {
  const [order] = await db.insert(orders).values({
    userId,
    stripeSessionId: sessionId,
    shippingMethod: "standard",
    carrier: "deutsche_post",
    amountCents: 495,
    currency: "EUR",
    status: "pending_payment",
    snapshot: {
      kind: "letter",
      title: "Synthetic webhook order",
      sender: { name: "Synthetic sender", street: "Teststraße 1", postalCode: "10115", city: "Berlin", country: "DE", email: "", phone: "" },
      recipient: { name: "Synthetic recipient", line1: "Testweg 2", line2: "50667 Köln" },
      reference: "",
      subject: "Synthetic fixture",
      body: "No real document or customer data.",
      letterDate: "2026-01-01T00:00:00.000Z",
    },
  }).returning({ id: orders.id });
  return order!.id;
}

async function createSyntheticGuestOrder(purchaserEmail: string, sessionId: string) {
  const [guestSession] = await db.insert(guestOrderSessions).values({
    tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  }).returning({ id: guestOrderSessions.id });
  const [order] = await db.insert(orders).values({
    guestSessionId: guestSession!.id,
    stripeSessionId: sessionId,
    shippingMethod: "registered",
    carrier: "deutsche_post",
    amountCents: 1195,
    currency: "EUR",
    status: "pending_payment",
    snapshot: {
      kind: "letter",
      sourceDocument: "uploaded_pdf",
      title: "Synthetic guest webhook order",
      sender: { name: "Synthetic guest", street: "Teststraße 1", postalCode: "10115", city: "Berlin", country: "DE", email: purchaserEmail, phone: "" },
      recipient: { name: "Synthetic recipient", line1: "Testweg 2", line2: "50667 Köln" },
      reference: "",
      subject: "Synthetic fixture",
      body: "No real document or customer data.",
      letterDate: "2026-01-01T00:00:00.000Z",
    },
  }).returning({ id: orders.id });
  return { orderId: order!.id, guestSessionId: guestSession!.id };
}

async function sendSignedEvent(
  request: APIRequestContext,
  type: string,
  object: Record<string, unknown>,
) {
  const payload = JSON.stringify({
    id: `evt_test_${randomUUID()}`,
    object: "event",
    api_version: "2025-01-27.acacia",
    created: Math.floor(Date.now() / 1000),
    data: { object },
    livemode: false,
    pending_webhooks: 1,
    request: null,
    type,
  });
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload,
    secret: webhookSecret!,
  });
  return request.post("/api/stripe/webhook", {
    data: payload,
    headers: {
      "content-type": "application/json",
      "stripe-signature": signature,
    },
  });
}

test("letter-order payment webhook is bound to its stored Checkout Session and ignores duplicate success", async ({ request }) => {
  test.skip(!localDatabase || !webhookSecret || process.env.RUN_LOCAL_STRIPE_WEBHOOK_E2E !== "1" || !process.env.DATABASE_URL,
    "Requires the isolated DB and explicit local synthetic-webhook mode");
  const user = await createSyntheticUser(request);
  const sessionId = `cs_test_${randomUUID()}`;
  const orderId = await createSyntheticOrder(user.id, sessionId);
  const session = {
    id: sessionId,
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    payment_method_types: ["card"],
    metadata: { orderId, userId: user.id, kind: "letter" },
  };

  try {
    const mismatchedSession = await sendSignedEvent(request, "checkout.session.completed", { ...session, id: `cs_test_${randomUUID()}` });
    expect(mismatchedSession.status()).toBe(200);
    const [pendingOrder] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
    expect(pendingOrder?.status).toBe("pending_payment");
    const beforePayment = await db.select({ orderId: orderConfirmationOutbox.orderId })
      .from(orderConfirmationOutbox).where(eq(orderConfirmationOutbox.orderId, orderId));
    expect(beforePayment).toHaveLength(0);

    const completed = await sendSignedEvent(request, "checkout.session.completed", session);
    const duplicate = await sendSignedEvent(request, "checkout.session.async_payment_succeeded", session);
    expect(completed.status()).toBe(200);
    expect(duplicate.status()).toBe(200);
    const [paidOrder] = await db.select({ status: orders.status, paidAt: orders.paidAt }).from(orders).where(eq(orders.id, orderId)).limit(1);
    expect(paidOrder?.status).toBe("paid");
    expect(paidOrder?.paidAt).toBeTruthy();
    const confirmations = await db.select({
      recipientEmail: orderConfirmationOutbox.recipientEmail,
      locale: orderConfirmationOutbox.locale,
    }).from(orderConfirmationOutbox).where(eq(orderConfirmationOutbox.orderId, orderId));
    expect(confirmations).toHaveLength(1);
    expect(confirmations[0]).toMatchObject({ recipientEmail: user.email, locale: "nl" });
    const paidNotifications = await db.select({ id: notifications.id }).from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.kind, "order_paid")));
    expect(paidNotifications).toHaveLength(1);
  } finally {
    await db.delete(users).where(eq(users.id, user.id));
  }
});

test("paid guest orders enqueue one localized confirmation to the guest sender email", async ({ request }) => {
  test.skip(!localDatabase || !webhookSecret || process.env.RUN_LOCAL_STRIPE_WEBHOOK_E2E !== "1" || !process.env.DATABASE_URL,
    "Requires the isolated DB and explicit local synthetic-webhook mode");
  const sessionId = `cs_test_${randomUUID()}`;
  const purchaserEmail = `guest-${randomUUID()}@example.invalid`;
  const { orderId, guestSessionId } = await createSyntheticGuestOrder(purchaserEmail, sessionId);
  const session = {
    id: sessionId,
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    payment_method_types: ["card"],
    metadata: { orderId, guestSessionId, kind: "letter", locale: "de" },
  };

  try {
    const completed = await sendSignedEvent(request, "checkout.session.completed", session);
    const duplicate = await sendSignedEvent(request, "checkout.session.async_payment_succeeded", session);
    expect(completed.status()).toBe(200);
    expect(duplicate.status()).toBe(200);

    const confirmations = await db.select({
      recipientEmail: orderConfirmationOutbox.recipientEmail,
      locale: orderConfirmationOutbox.locale,
    }).from(orderConfirmationOutbox).where(eq(orderConfirmationOutbox.orderId, orderId));
    expect(confirmations).toHaveLength(1);
    expect(confirmations[0]).toMatchObject({ recipientEmail: purchaserEmail, locale: "de" });
  } finally {
    await db.delete(orders).where(eq(orders.id, orderId));
    await db.delete(guestOrderSessions).where(eq(guestOrderSessions.id, guestSessionId));
  }
});

test("failed letter payments stay failed until a matching late success arrives, exactly once", async ({ request }) => {
  test.skip(!localDatabase || !webhookSecret || process.env.RUN_LOCAL_STRIPE_WEBHOOK_E2E !== "1" || !process.env.DATABASE_URL,
    "Requires the isolated DB and explicit local synthetic-webhook mode");
  const user = await createSyntheticUser(request);
  const sessionId = `cs_test_${randomUUID()}`;
  const orderId = await createSyntheticOrder(user.id, sessionId);
  const session = {
    id: sessionId,
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "unpaid",
    payment_method_types: ["sepa_debit"],
    metadata: { orderId, userId: user.id, kind: "letter" },
  };

  try {
    const failed = await sendSignedEvent(request, "checkout.session.async_payment_failed", session);
    const duplicateFailure = await sendSignedEvent(request, "checkout.session.async_payment_failed", session);
    expect(failed.status()).toBe(200);
    expect(duplicateFailure.status()).toBe(200);
    let [order] = await db.select({ status: orders.status, paidAt: orders.paidAt }).from(orders).where(eq(orders.id, orderId)).limit(1);
    expect(order).toMatchObject({ status: "failed", paidAt: null });
    const beforeSuccess = await db.select({ orderId: orderConfirmationOutbox.orderId })
      .from(orderConfirmationOutbox).where(eq(orderConfirmationOutbox.orderId, orderId));
    expect(beforeSuccess).toHaveLength(0);

    const lateSuccess = await sendSignedEvent(request, "checkout.session.async_payment_succeeded", { ...session, payment_status: "paid" });
    const duplicateSuccess = await sendSignedEvent(request, "checkout.session.completed", { ...session, payment_status: "paid" });
    expect(lateSuccess.status()).toBe(200);
    expect(duplicateSuccess.status()).toBe(200);
    [order] = await db.select({ status: orders.status, paidAt: orders.paidAt }).from(orders).where(eq(orders.id, orderId)).limit(1);
    expect(order?.status).toBe("paid");
    expect(order?.paidAt).toBeTruthy();
    const confirmations = await db.select({ orderId: orderConfirmationOutbox.orderId })
      .from(orderConfirmationOutbox).where(eq(orderConfirmationOutbox.orderId, orderId));
    expect(confirmations).toHaveLength(1);
    const paidNotifications = await db.select({ id: notifications.id }).from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.kind, "order_paid")));
    expect(paidNotifications).toHaveLength(1);
  } finally {
    await db.delete(users).where(eq(users.id, user.id));
  }
});

test("duplicate paid Checkout Session webhook grants email credits once", async ({
  request,
}) => {
  test.skip(
    !localDatabase ||
      !webhookSecret ||
      process.env.RUN_LOCAL_STRIPE_WEBHOOK_E2E !== "1" ||
      !process.env.DATABASE_URL,
    "Requires the isolated DB and explicit local synthetic-webhook mode",
  );
  const user = await createSyntheticUser(request);
  const sessionId = `cs_test_${randomUUID()}`;
  const session = {
    id: sessionId,
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    payment_method_types: ["card"],
    metadata: { userId: user.id, kind: "email_credits", credits: "10" },
  };

  try {
    const first = await sendSignedEvent(
      request,
      "checkout.session.completed",
      session,
    );
    const duplicateDelivery = await sendSignedEvent(
      request,
      "checkout.session.async_payment_succeeded",
      session,
    );
    expect(first.status()).toBe(200);
    expect(duplicateDelivery.status()).toBe(200);

    const [storedUser] = await db
      .select({ emailCredits: users.emailCredits })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    const [grant] = await db
      .select({ stripeSessionId: stripeCreditGrants.stripeSessionId })
      .from(stripeCreditGrants)
      .where(eq(stripeCreditGrants.stripeSessionId, sessionId))
      .limit(1);

    expect(storedUser?.emailCredits).toBe(10);
    expect(grant?.stripeSessionId).toBe(sessionId);
  } finally {
    await db.delete(users).where(eq(users.id, user.id));
  }
});

test("subscription lifecycle webhook updates entitlement and refuses another subscription", async ({
  request,
}) => {
  test.skip(
    !localDatabase ||
      !webhookSecret ||
      process.env.RUN_LOCAL_STRIPE_WEBHOOK_E2E !== "1" ||
      !process.env.DATABASE_URL,
    "Requires the isolated DB and explicit local synthetic-webhook mode",
  );
  const user = await createSyntheticUser(request);
  const subscriptionId = `sub_test_${randomUUID()}`;
  const subscription = (status: string, id = subscriptionId) => ({
    id,
    object: "subscription",
    status,
    metadata: { userId: user.id, kind: "pro" },
  });

  try {
    const created = await sendSignedEvent(
      request,
      "customer.subscription.created",
      subscription("active"),
    );
    expect(created.status()).toBe(200);
    let [storedUser] = await db
      .select({
        plan: users.plan,
        stripeSubscriptionId: users.stripeSubscriptionId,
        subscriptionStatus: users.subscriptionStatus,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    expect(storedUser).toMatchObject({
      plan: "pro",
      stripeSubscriptionId: subscriptionId,
      subscriptionStatus: "active",
    });

    const delinquent = await sendSignedEvent(
      request,
      "customer.subscription.updated",
      subscription("past_due"),
    );
    expect(delinquent.status()).toBe(200);
    [storedUser] = await db
      .select({
        plan: users.plan,
        stripeSubscriptionId: users.stripeSubscriptionId,
        subscriptionStatus: users.subscriptionStatus,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    expect(storedUser).toMatchObject({
      plan: "free",
      subscriptionStatus: "past_due",
    });

    const wrongSubscription = await sendSignedEvent(
      request,
      "customer.subscription.created",
      subscription("active", `sub_other_${randomUUID()}`),
    );
    expect(wrongSubscription.status()).toBe(200);
    [storedUser] = await db
      .select({
        plan: users.plan,
        stripeSubscriptionId: users.stripeSubscriptionId,
        subscriptionStatus: users.subscriptionStatus,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    expect(storedUser).toMatchObject({
      plan: "free",
      stripeSubscriptionId: subscriptionId,
    });

    const cancelled = await sendSignedEvent(
      request,
      "customer.subscription.deleted",
      subscription("canceled"),
    );
    expect(cancelled.status()).toBe(200);
    [storedUser] = await db
      .select({
        plan: users.plan,
        stripeSubscriptionId: users.stripeSubscriptionId,
        subscriptionStatus: users.subscriptionStatus,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    expect(storedUser).toMatchObject({
      plan: "free",
      subscriptionStatus: "canceled",
    });
  } finally {
    await db.delete(users).where(eq(users.id, user.id));
  }
});

test("guest payment webhook is bound to its session, removes the temporary draft, and retains the original order PDF", async ({ request }) => {
  test.skip(!localDatabase || !webhookSecret || process.env.RUN_LOCAL_STRIPE_WEBHOOK_E2E !== "1" || !process.env.DATABASE_URL,
    "Requires the isolated DB and explicit local synthetic-webhook mode");

  const guestTokenHash = randomBytes(32).toString("hex");
  const [guestSession] = await db.insert(guestOrderSessions).values({
    tokenHash: guestTokenHash,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  }).returning({ id: guestOrderSessions.id });
  let orderId: string | null = null;
  try {
    const original = Buffer.from("%PDF-1.7\\nsynthetic guest source\\n%%EOF");
    const encrypted = encryptDocumentBytes(original);
    const sha256 = createHash("sha256").update(original).digest("hex");
    const sessionId = `cs_test_${randomUUID()}`;
    const [order] = await db.insert(orders).values({
      userId: null,
      guestSessionId: guestSession!.id,
      stripeSessionId: sessionId,
      shippingMethod: "standard",
      carrier: "deutsche_post",
      amountCents: 495,
      currency: "EUR",
      status: "pending_payment",
      termsAcceptedAt: new Date(),
      termsVersion: "guest-print-mail-2026-12-16",
      snapshot: {
        kind: "letter",
        sourceDocument: "uploaded_pdf",
        title: "synthetic-guest.pdf",
        sender: { name: "Synthetic guest", street: "Teststraße 1", postalCode: "10115", city: "Berlin", country: "DE", email: "guest@example.invalid", phone: "" },
        recipient: { name: "Synthetic recipient", line1: "Testweg 2", line2: "50667 Köln", country: "DE" },
        reference: "",
        subject: "",
        body: "",
        letterDate: new Date().toISOString(),
      },
    }).returning({ id: orders.id });
    orderId = order!.id;
    await db.insert(orderDocuments).values({
      orderId,
      filename: "synthetic-guest.pdf",
      pdfData: encrypted,
      pdfSize: original.length,
      sha256,
      pageCount: 1,
    });
    await db.insert(guestOrderDrafts).values({
      guestSessionId: guestSession!.id,
      filename: "synthetic-guest.pdf",
      pdfData: encrypted,
      pdfSize: original.length,
      sha256,
      pageCount: 1,
      encryptedData: "enc:v1:synthetic-test-envelope",
    });

    const session = {
      id: sessionId,
      object: "checkout.session",
      mode: "payment",
      status: "complete",
      payment_status: "paid",
      payment_method_types: ["card"],
      metadata: { orderId, guestSessionId: guestSession!.id, kind: "letter" },
    };
    const wrongBinding = await sendSignedEvent(request, "checkout.session.completed", {
      ...session,
      metadata: { ...session.metadata, guestSessionId: randomUUID() },
    });
    expect(wrongBinding.status()).toBe(200);
    const [stillPending] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
    expect(stillPending?.status).toBe("pending_payment");

    const paid = await sendSignedEvent(request, "checkout.session.completed", session);
    const duplicate = await sendSignedEvent(request, "checkout.session.async_payment_succeeded", session);
    expect(paid.status()).toBe(200);
    expect(duplicate.status()).toBe(200);
    const [storedOrder] = await db.select({ status: orders.status, paidAt: orders.paidAt }).from(orders).where(eq(orders.id, orderId)).limit(1);
    expect(storedOrder?.status).toBe("paid");
    expect(storedOrder?.paidAt).toBeTruthy();
    const temporaryDrafts = await db.select({ id: guestOrderDrafts.id }).from(guestOrderDrafts)
      .where(eq(guestOrderDrafts.guestSessionId, guestSession!.id));
    const retainedDocuments = await db.select({ sha256: orderDocuments.sha256 }).from(orderDocuments)
      .where(eq(orderDocuments.orderId, orderId));
    expect(temporaryDrafts).toHaveLength(0);
    expect(retainedDocuments).toMatchObject([{ sha256 }]);
  } finally {
    if (orderId) await db.delete(orders).where(eq(orders.id, orderId));
    await db.delete(guestOrderSessions).where(eq(guestOrderSessions.id, guestSession!.id));
  }
});
