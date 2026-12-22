import { randomUUID } from "node:crypto";
import { and, asc, eq, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderConfirmationOutbox, orders } from "@/db/schema";
import { sendOrderConfirmationEmail } from "@/lib/email";
import { ProviderNotConfiguredError } from "@/lib/provider-errors";
import { orderConfirmationRetryDelayMs } from "@/lib/order-confirmation-utils";
import type { ShippingMethod } from "@/lib/types";

const LEASE_DURATION_MS = 2 * 60 * 1000;
const UNCONFIGURED_RETRY_DELAY_MS = 60 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 5;
const MAX_BATCH_SIZE = 25;

export interface OrderConfirmationOutboxRun {
  claimed: number;
  sent: number;
  deferred: number;
}

function safeErrorCode(error: unknown): string {
  if (error instanceof ProviderNotConfiguredError) return "smtp_not_configured";
  if (error && typeof error === "object" && "code" in error) {
    const code = String(error.code);
    if (/^[a-z0-9_-]{1,64}$/i.test(code)) return code.toLowerCase();
  }
  return "delivery_failed";
}

function boundedBatchSize(limit: number | undefined): number {
  if (!Number.isFinite(limit)) return DEFAULT_BATCH_SIZE;
  return Math.max(1, Math.min(MAX_BATCH_SIZE, Math.trunc(limit!)));
}

/**
 * Claims due rows with a compare-and-set lease, then sends sequentially outside
 * the DB transaction. A crashed worker's lease expires and makes the row
 * eligible again; a unique order_id keeps duplicate Stripe events idempotent.
 */
export async function processPendingOrderConfirmations(options: {
  limit?: number;
  orderId?: string;
} = {}): Promise<OrderConfirmationOutboxRun> {
  const limit = boundedBatchSize(options.limit);
  const now = new Date();
  const eligibility = or(
    eq(orderConfirmationOutbox.status, "pending"),
    and(
      eq(orderConfirmationOutbox.status, "sending"),
      lte(orderConfirmationOutbox.leaseExpiresAt, now),
    ),
  );
  const predicates = [lte(orderConfirmationOutbox.nextAttemptAt, now), eligibility];
  if (options.orderId) predicates.push(eq(orderConfirmationOutbox.orderId, options.orderId));

  const due = await db
    .select({ orderId: orderConfirmationOutbox.orderId })
    .from(orderConfirmationOutbox)
    .where(and(...predicates))
    .orderBy(asc(orderConfirmationOutbox.nextAttemptAt), asc(orderConfirmationOutbox.createdAt))
    .limit(limit);

  const result: OrderConfirmationOutboxRun = { claimed: 0, sent: 0, deferred: 0 };
  for (const candidate of due) {
    const leaseToken = randomUUID();
    const claimedAt = new Date();
    const [message] = await db
      .update(orderConfirmationOutbox)
      .set({
        status: "sending",
        attempts: sql`${orderConfirmationOutbox.attempts} + 1`,
        leaseToken,
        leaseExpiresAt: new Date(claimedAt.getTime() + LEASE_DURATION_MS),
      })
      .where(and(
        eq(orderConfirmationOutbox.orderId, candidate.orderId),
        lte(orderConfirmationOutbox.nextAttemptAt, claimedAt),
        or(
          eq(orderConfirmationOutbox.status, "pending"),
          and(
            eq(orderConfirmationOutbox.status, "sending"),
            lte(orderConfirmationOutbox.leaseExpiresAt, claimedAt),
          ),
        ),
      ))
      .returning({
        orderId: orderConfirmationOutbox.orderId,
        recipientEmail: orderConfirmationOutbox.recipientEmail,
        locale: orderConfirmationOutbox.locale,
        attempts: orderConfirmationOutbox.attempts,
      });
    if (!message) continue; // Another worker won the claim.
    result.claimed += 1;

    const [order] = await db
      .select({ amountCents: orders.amountCents, shippingMethod: orders.shippingMethod })
      .from(orders)
      .where(eq(orders.id, message.orderId))
      .limit(1);
    if (!order || (order.shippingMethod !== "standard" && order.shippingMethod !== "registered")) {
      await deferForRetry(message.orderId, leaseToken, message.attempts, "order_unavailable");
      result.deferred += 1;
      continue;
    }

    let delivery: { demo: boolean };
    try {
      delivery = await sendOrderConfirmationEmail({
        to: message.recipientEmail,
        orderId: message.orderId,
        amountCents: order.amountCents,
        shippingMethod: order.shippingMethod as ShippingMethod,
        locale: message.locale,
      });
    } catch (error) {
      const code = safeErrorCode(error);
      await deferForRetry(message.orderId, leaseToken, message.attempts, code);
      console.warn("[order confirmation] delivery deferred", { orderId: message.orderId, code });
      result.deferred += 1;
      continue;
    }

    if (delivery.demo) {
      await deferForRetry(
        message.orderId,
        leaseToken,
        message.attempts,
        "smtp_not_configured",
        UNCONFIGURED_RETRY_DELAY_MS,
      );
      result.deferred += 1;
      continue;
    }

    const [sent] = await db
      .update(orderConfirmationOutbox)
      .set({
        status: "sent",
        recipientEmail: "",
        leaseToken: null,
        leaseExpiresAt: null,
        lastError: null,
        sentAt: new Date(),
      })
      .where(and(
        eq(orderConfirmationOutbox.orderId, message.orderId),
        eq(orderConfirmationOutbox.leaseToken, leaseToken),
      ))
      .returning({ orderId: orderConfirmationOutbox.orderId });
    if (!sent) {
      // SMTP accepted the message but this worker no longer owns the lease.
      // The stable Message-ID helps mail clients suppress any recovery retry.
      console.error("[order confirmation] delivery lease lost after SMTP acceptance", {
        orderId: message.orderId,
      });
      continue;
    }
    result.sent += 1;
  }

  return result;
}

async function deferForRetry(
  orderId: string,
  leaseToken: string,
  attempts: number,
  errorCode: string,
  delayMs = orderConfirmationRetryDelayMs(attempts),
): Promise<void> {
  await db
    .update(orderConfirmationOutbox)
    .set({
      status: "pending",
      nextAttemptAt: new Date(Date.now() + delayMs),
      leaseToken: null,
      leaseExpiresAt: null,
      lastError: errorCode.slice(0, 64),
    })
    .where(and(
      eq(orderConfirmationOutbox.orderId, orderId),
      eq(orderConfirmationOutbox.leaseToken, leaseToken),
    ));
}
