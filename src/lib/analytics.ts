import { hasConsent } from "@/lib/consent";

export type ConversionEventName =
  | "cta_click"
  | "checkout_step"
  | "voucher_applied"
  | "upload_success"
  | "rdw_lookup"
  | "why_cheaper_toggle";

export interface ConversionEventPayload {
  event: ConversionEventName;
  label?: string;
  step?: string;
  timestamp: string;
}

/**
 * Fires privacy-safe conversion events ONLY after explicit analytics opt-in.
 * Dispatches a lightweight DOM CustomEvent so any future self-hosted analytics
 * adapter can subscribe without adding third-party trackers.
 */
export function trackEvent(event: ConversionEventName, meta?: { label?: string; step?: string }): boolean {
  if (typeof window === "undefined") return false;
  if (!hasConsent("analytics")) return false;
  const payload: ConversionEventPayload = {
    event,
    label: meta?.label,
    step: meta?.step,
    timestamp: new Date().toISOString(),
  };
  window.dispatchEvent(new CustomEvent<ConversionEventPayload>("postai:analytics", { detail: payload }));
  return true;
}
