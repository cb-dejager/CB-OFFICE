/** Read-only Deutsche Post / DHL shipment tracking. Server-side only. */
import type { ShipmentStatus } from "@/lib/types";

export type TrackingEvent = {
  status: ShipmentStatus;
  rawStatus: string;
  detail: string | null;
  occurredAt: Date | null;
};

export type TrackingFetchResult =
  | {
      ok: true;
      status: ShipmentStatus;
      rawStatus: string;
      detail: string | null;
      occurredAt: Date | null;
      events: TrackingEvent[];
    }
  | { ok: false; reason: "not_configured" | "network_error" | "access_denied" | "not_found" | "provider_error" | "invalid_response" };

const TRACKING_URL = "https://api-eu.dhl.com/track/shipments";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 256 * 1024;
const MAX_EVENTS = 20;
const MAX_DETAIL = 400;

function textOf(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "description" in value) {
    const inner = (value as { description?: unknown }).description;
    return typeof inner === "string" ? inner : null;
  }
  return null;
}

function parseTimestamp(value: unknown): Date | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Map DHL status codes plus German descriptions to our normalized statuses. */
export function normalizeDhlStatus(statusCode: string | null, description: string | null): ShipmentStatus {
  const code = (statusCode ?? "").toLowerCase();
  const text = (description ?? "").toLowerCase();
  const isReturn = /retour|rücksendung|ruecksendung|zurück|zurueck/.test(text);
  if (code === "delivered") return "delivered";
  if (code === "failure") return isReturn ? "returned" : "exception";
  if (code === "pre-transit") return "accepted";
  if (code === "transit") {
    if (isReturn) return "returned";
    if (/zustellung|zugestellt|ausgeliefert/.test(text)) return "out_for_delivery";
    return "in_transit";
  }
  return "unknown";
}

function eventFrom(entry: unknown): TrackingEvent | null {
  if (!entry || typeof entry !== "object") return null;
  const record = entry as Record<string, unknown>;
  const rawStatus = typeof record.statusCode === "string" && record.statusCode.trim() !== ""
    ? record.statusCode.trim().slice(0, 120)
    : "unknown";
  const detail = textOf(record.description);
  return {
    status: normalizeDhlStatus(rawStatus, detail),
    rawStatus,
    detail: detail ? detail.slice(0, MAX_DETAIL) : null,
    occurredAt: parseTimestamp(record.timestamp),
  };
}

/**
 * Fetches the current carrier status for one tracking code. Uses the same DHL
 * developer API key as the Internetmarke integration; without that product
 * enabled the provider answers 401/403 and we degrade to "access_denied".
 */
export async function fetchDeutschePostTracking(
  trackingCode: string,
  apiKey: string | null,
): Promise<TrackingFetchResult> {
  const code = trackingCode.trim();
  const key = apiKey?.trim() ?? "";
  if (key === "" || code === "" || code.length > 60 || /[\x00-\x1f\x7f]/.test(code)) {
    return { ok: false, reason: "not_configured" };
  }

  let response: Response;
  try {
    const url = new URL(TRACKING_URL);
    url.searchParams.set("trackingCode", code);
    url.searchParams.set("language", "de");
    response = await fetch(url, {
      headers: { "DHL-API-Key": key, Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, reason: "network_error" };
  }

  if (response.status === 401 || response.status === 403) return { ok: false, reason: "access_denied" };
  if (response.status === 404) return { ok: false, reason: "not_found" };
  if (!response.ok) return { ok: false, reason: "provider_error" };

  let payload: unknown;
  try {
    const raw = await response.text();
    if (raw.length > MAX_RESPONSE_BYTES) return { ok: false, reason: "invalid_response" };
    payload = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "invalid_response" };
  }

  const shipments = (payload as { shipments?: unknown } | null)?.shipments;
  if (!Array.isArray(shipments)) return { ok: false, reason: "invalid_response" };
  if (shipments.length === 0) {
    // The carrier does not know (yet) this code: report a neutral unknown.
    return { ok: true, status: "unknown", rawStatus: "unknown", detail: null, occurredAt: null, events: [] };
  }

  const shipment = shipments[0] as Record<string, unknown>;
  const statusRecord = (shipment.status ?? {}) as Record<string, unknown>;
  const rawStatus = typeof statusRecord.statusCode === "string" && statusRecord.statusCode.trim() !== ""
    ? statusRecord.statusCode.trim().slice(0, 120)
    : "unknown";
  const detail = textOf(statusRecord.description);
  const status: ShipmentStatus = normalizeDhlStatus(rawStatus, detail);
  const occurredAt = parseTimestamp(statusRecord.timestamp);

  const rawEvents = Array.isArray(shipment.events) ? shipment.events : [];
  const events = rawEvents.slice(0, MAX_EVENTS)
    .map(eventFrom)
    .filter((event): event is TrackingEvent => event !== null);

  return {
    ok: true,
    status,
    rawStatus,
    detail: detail ? detail.slice(0, MAX_DETAIL) : null,
    occurredAt,
    events,
  };
}
