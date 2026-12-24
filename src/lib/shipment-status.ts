import type { ShipmentStatus } from "@/lib/types";

/** Normalized carrier statuses we track for Deutsche Post shipments. */
export const SHIPMENT_STATUSES: readonly ShipmentStatus[] = [
  "unknown",
  "accepted",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "returned",
  "exception",
];

const LABELS: Record<ShipmentStatus, { nl: string; de: string }> = {
  unknown: { nl: "Status onbekend", de: "Status unbekannt" },
  accepted: { nl: "Aangenomen door de vervoerder", de: "Vom Versanddienstleister angenommen" },
  in_transit: { nl: "Onderweg", de: "Unterwegs" },
  out_for_delivery: { nl: "Wordt bezorgd", de: "Wird zugestellt" },
  delivered: { nl: "Bezorgd", de: "Zugestellt" },
  returned: { nl: "Retour gezonden", de: "Rücksendung" },
  exception: { nl: "Vertraging of probleem", de: "Verzögerung oder Problem" },
};

export function shipmentStatusLabel(status: ShipmentStatus, locale: "nl" | "de"): string {
  return (LABELS[status] ?? LABELS.unknown)[locale === "de" ? "de" : "nl"];
}

/** Statuses after which we stop polling the carrier for this order. */
export function isTerminalShipmentStatus(status: ShipmentStatus): boolean {
  return status === "delivered" || status === "returned";
}

export function normalizeShipmentStatus(value: unknown): ShipmentStatus {
  return typeof value === "string" && (SHIPMENT_STATUSES as readonly string[]).includes(value)
    ? (value as ShipmentStatus)
    : "unknown";
}
