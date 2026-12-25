/**
 * Granular, opt-in cookie consent store (DSGVO / TTDSG compliant).
 * Analytics and marketing stay strictly OFF until the visitor explicitly opts in.
 */

export type ConsentCategory = "necessary" | "analytics" | "marketing";

export interface CookieConsentState {
  version: 2;
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
}

export const CONSENT_STORAGE_KEY = "postai.cookieConsent.v2";
const LEGACY_ACK_KEY = "postai.cookieAck";

const listeners = new Set<() => void>();

export function subscribeConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  for (const listener of listeners) listener();
}

export function readConsent(): CookieConsentState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
    if (
      parsed &&
      parsed.version === 2 &&
      typeof parsed.analytics === "boolean" &&
      typeof parsed.marketing === "boolean"
    ) {
      return {
        version: 2,
        necessary: true,
        analytics: parsed.analytics,
        marketing: parsed.marketing,
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveConsent(input: { analytics: boolean; marketing: boolean }): CookieConsentState {
  const next: CookieConsentState = {
    version: 2,
    necessary: true,
    analytics: Boolean(input.analytics),
    marketing: Boolean(input.marketing),
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
      window.localStorage.setItem(LEGACY_ACK_KEY, "1");
    } catch {
      // Storage unavailable (private mode).
    }
  }
  notify();
  return next;
}

export function resetConsent(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_ACK_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  notify();
}

export function hasConsent(category: ConsentCategory): boolean {
  if (category === "necessary") return true;
  const state = readConsent();
  if (!state) return false;
  return Boolean(state[category]);
}
