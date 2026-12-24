import { and, eq, gt, isNotNull, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { communicationEmailOutbox, orders, shipmentTrackingEvents, users } from "@/db/schema";
import { createNotification } from "@/lib/notifications";
import { fetchDeutschePostTracking } from "@/lib/postal/deutsche-post/tracking";
import { isTerminalShipmentStatus, normalizeShipmentStatus, shipmentStatusLabel } from "@/lib/shipment-status";
import { getResolvedSettings } from "@/lib/system-settings";
import type { ShipmentStatus } from "@/lib/types";

/** Per-order minimum time between carrier lookups. */
const TRACK_INTERVAL_MS = 30 * 60 * 1000;
/** Stop polling shipments older than this. */
const MAX_TRACK_AGE_MS = 60 * 24 * 60 * 60 * 1000;
const DEFAULT_BATCH = 5;
const MAX_BATCH = 20;

export interface ShipmentTrackingRun {
  checked: number;
  updated: number;
  notified: number;
  skipped: number;
}

function boundedLimit(limit: number | undefined): number {
  if (!Number.isFinite(limit)) return DEFAULT_BATCH;
  return Math.max(1, Math.min(MAX_BATCH, Math.trunc(limit!)));
}

/**
 * Polls Deutsche Post for sent orders that have a tracking code, records the
 * reported events and notifies the customer (in-app + e-mail) whenever the
 * normalized status changes. Every step is idempotent: carrier events use a
 * unique event key and each lifecycle mail has its own outbox event key.
 */
export async function trackDueShipments(input: { limit?: number } = {}): Promise<ShipmentTrackingRun> {
  const limit = boundedLimit(input.limit);
  const now = new Date();
  const staleBefore = new Date(now.getTime() - TRACK_INTERVAL_MS);
  const oldestAllowed = new Date(now.getTime() - MAX_TRACK_AGE_MS);

  const due = await db.select({
    id: orders.id,
    userId: orders.userId,
    trackingCode: orders.trackingCode,
    trackingStatus: orders.trackingStatus,
    snapshot: orders.snapshot,
    sentAt: orders.sentAt,
  }).from(orders)
    .where(and(
      eq(orders.status, "sent"),
      eq(orders.carrier, "deutsche_post"),
      isNotNull(orders.trackingCode),
      isNotNull(orders.sentAt),
      gt(orders.sentAt, oldestAllowed),
      or(isNull(orders.lastTrackedAt), lt(orders.lastTrackedAt, staleBefore)),
    ))
    .orderBy(orders.lastTrackedAt)
    .limit(limit);

  const settings = await getResolvedSettings();
  const apiKey = settings.deutschePostClientId;

  const run: ShipmentTrackingRun = { checked: 0, updated: 0, notified: 0, skipped: 0 };

  for (const order of due) {
    if (!order.trackingCode) continue;
    // Skip terminal shipments and recently checked ones.
    const current = normalizeShipmentStatus(order.trackingStatus);
    if (isTerminalShipmentStatus(current)) { run.skipped += 1; continue; }

    run.checked += 1;
    const result = await fetchDeutschePostTracking(order.trackingCode, apiKey);
    await db.update(orders).set({ lastTrackedAt: now, updatedAt: now }).where(eq(orders.id, order.id));

    if (!result.ok) {
      // Degrade gracefully: the next run simply tries again later.
      run.skipped += 1;
      continue;
    }

    // Store carrier-reported events (idempotent per order + status + moment).
    const events = result.events.length > 0 ? result.events : [{
      status: result.status,
      rawStatus: result.rawStatus,
      detail: result.detail,
      occurredAt: result.occurredAt ?? now,
    }];
    for (const event of events) {
      const occurredAt = event.occurredAt ?? now;
      await db.insert(shipmentTrackingEvents).values({
        orderId: order.id,
        trackingCode: order.trackingCode,
        status: event.status,
        rawStatus: event.rawStatus,
        detail: event.detail,
        occurredAt,
        eventKey: `evt:${order.id}:${event.rawStatus}:${occurredAt.toISOString()}`.slice(0, 200),
      }).onConflictDoNothing({ target: shipmentTrackingEvents.eventKey });
    }

    const next: ShipmentStatus = result.status;
    const changed = next !== current && next !== "unknown";
    if (next !== current) {
      await db.update(orders).set({
        trackingStatus: next,
        trackingStatusAt: result.occurredAt ?? now,
        updatedAt: now,
      }).where(eq(orders.id, order.id));
      run.updated += 1;
    }

    if (changed) {
      const title = order.snapshot?.title ?? "";
      if (order.userId) {
        await createNotification(order.userId, "shipment_status", {
          title,
          orderId: order.id,
          trackingCode: order.trackingCode,
          status: next,
          statusLabel: shipmentStatusLabel(next, "nl"),
        });
      }
      const senderEmail = order.userId ? null : order.snapshot?.sender?.email ?? null;
      const account = order.userId
        ? await db.select({
            email: users.email,
            preferredLocale: users.preferredLocale,
            shipmentStatusEmailsEnabled: users.shipmentStatusEmailsEnabled,
          }).from(users).where(eq(users.id, order.userId)).limit(1)
        : [];
      const locale = (account[0]?.preferredLocale === "de" ? "de" : "nl") as "nl" | "de";
      const recipient = order.userId ? account[0]?.email : senderEmail;
      const enabled = !order.userId || account[0]?.shipmentStatusEmailsEnabled === true;
      if (enabled && recipient) {
        await db.insert(communicationEmailOutbox).values({
          eventKey: `shipment-status:${order.id}:${next}`,
          kind: "shipment_status",
          userId: order.userId,
          orderId: order.id,
          locale,
          payload: {
            trackingCode: order.trackingCode,
            status: next,
            statusLabel: shipmentStatusLabel(next, locale),
            orderTitle: title,
          },
        }).onConflictDoNothing({ target: communicationEmailOutbox.eventKey });
      }
      run.notified += 1;
    }
  }

  return run;
}
