/**
 * Central legal & company configuration for next.collabrains.nl (PostAI).
 *
 * Fill the single UG_REGISTRATION_PLACEHOLDER block below after the German
 * UG (haftungsbeschränkt) registration is completed. CI fails via
 * `node scripts/check-company-placeholders.mjs` as long as "PLACEHOLDER"
 * remains inside this file (use `--allow-placeholder` only for staging previews).
 */

export const COMPANY_LEGAL = {
  brandName: "CollaBrains PostAI",
  productName: "PostAI",
  domain: "https://next.collabrains.nl",
  supportEmail: "support@collabrains.nl",
  privacyEmail: "support@collabrains.nl",
  responseSla: {
    de: "Antwort innerhalb von 24 h an Werktagen",
    nl: "Antwoord binnen 24 uur op werkdagen",
    en: "Reply within 24 hours on business days",
  },
  pickupCutoffHourBerlin: 10,
  pickupTimezone: "Europe/Berlin",
  // Verified active payment methods shown in trust strips and footer.
  // Add "sepa" or "klarna" only after they are activated in Stripe live mode.
  activePaymentMethods: ["stripe_card", "ideal"] as const,
  // ── SINGLE UG_REGISTRATION_PLACEHOLDER BLOCK (fill after UG registration) ──
  legalName: "CollaBrains UG (haftungsbeschränkt) [PLACEHOLDER: i.G. nach Eintragung]",
  streetAddress: "[PLACEHOLDER: Straße & Hausnummer]",
  postalCity: "[PLACEHOLDER: PLZ Ort]",
  country: "Deutschland",
  managingDirector: "[PLACEHOLDER: Vor- und Nachname Geschäftsführer]",
  registerCourt: "[PLACEHOLDER: Amtsgericht Ort]",
  registerNumber: "[PLACEHOLDER: HRB XXXXX]",
  vatId: "[PLACEHOLDER: USt-IdNr. DE XXXXXXXXX oder Kleinunternehmer-Hinweis]",
  contentResponsible: "[PLACEHOLDER: Verantwortlich gem. § 18 Abs. 2 MStV]",
  // ── END UG_REGISTRATION_PLACEHOLDER BLOCK ───────────────────────────────────
} as const;

/** Exact list of fields to fill right after UG registration (used by admin/report). */
export const UG_REGISTRATION_FIELDS = [
  "legalName",
  "streetAddress",
  "postalCity",
  "managingDirector",
  "registerCourt",
  "registerNumber",
  "vatId",
  "contentResponsible",
] as const;

export function hasPendingCompanyPlaceholders(): boolean {
  return UG_REGISTRATION_FIELDS.some((key) =>
    String(COMPANY_LEGAL[key]).includes("PLACEHOLDER"),
  );
}

/** Optional PostNL international comparison price ONLY if supplied via verified env var. */
export function getVerifiedPostNlComparisonCents(): number | null {
  const raw = process.env.NEXT_PUBLIC_VERIFIED_POSTNL_INTL_CENTS;
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const cents = Number(raw.trim());
  return Number.isSafeInteger(cents) && cents > 0 && cents < 50_000 ? cents : null;
}

export const PAYMENT_METHOD_LABELS: Record<
  (typeof COMPANY_LEGAL.activePaymentMethods)[number],
  { de: string; nl: string; en: string }
> = {
  stripe_card: { de: "Kredit- / Debitkarte (Stripe)", nl: "Kaartbetaling (Stripe)", en: "Card payment (Stripe)" },
  ideal: { de: "iDEAL (über Stripe)", nl: "iDEAL (via Stripe)", en: "iDEAL (via Stripe)" },
};
