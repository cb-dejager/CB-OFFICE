"use client";

import { Badge, type BadgeTone } from "@/components/ui";
import { useI18n } from "@/i18n/provider";
import type { MessageKey } from "@/i18n/messages";
import type { LetterStatus, OrderStatus, ShipmentStatus } from "@/lib/types";

const letterTone: Record<LetterStatus, BadgeTone> = {
  draft: "neutral",
  ready: "brand",
  ordered: "warning",
  sent: "success",
};

const letterLabel: Record<LetterStatus, MessageKey> = {
  draft: "letters.statusDraft",
  ready: "letters.statusReady",
  ordered: "letters.statusOrdered",
  sent: "letters.statusSent",
};

export function LetterStatusBadge({ status }: { status: LetterStatus }) {
  const { t } = useI18n();
  return <Badge tone={letterTone[status]}>{t(letterLabel[status])}</Badge>;
}

const orderTone: Record<OrderStatus, BadgeTone> = {
  pending_payment: "warning",
  paid: "info",
  sent: "success",
  cancelled: "neutral",
  failed: "danger",
};

const orderLabel: Record<OrderStatus, MessageKey> = {
  pending_payment: "orders.status.pending_payment",
  paid: "orders.status.paid",
  sent: "orders.status.sent",
  cancelled: "orders.status.cancelled",
  failed: "orders.status.failed",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useI18n();
  return <Badge tone={orderTone[status]}>{t(orderLabel[status])}</Badge>;
}

const trackingTone: Record<ShipmentStatus, BadgeTone> = {
  unknown: "neutral",
  accepted: "info",
  in_transit: "info",
  out_for_delivery: "warning",
  delivered: "success",
  returned: "neutral",
  exception: "danger",
};

export const shipmentStatusLabelKey: Record<ShipmentStatus, MessageKey> = {
  unknown: "tracking.status.unknown",
  accepted: "tracking.status.accepted",
  in_transit: "tracking.status.in_transit",
  out_for_delivery: "tracking.status.out_for_delivery",
  delivered: "tracking.status.delivered",
  returned: "tracking.status.returned",
  exception: "tracking.status.exception",
};

/** Live carrier status (track & trace) for a sent shipment. */
export function ShipmentTrackingBadge({ status }: { status: ShipmentStatus }) {
  const { t } = useI18n();
  return <Badge tone={trackingTone[status]}>{t(shipmentStatusLabelKey[status])}</Badge>;
}
