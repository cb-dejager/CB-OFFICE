import type { Carrier, Country, ShippingMethod } from "@/lib/types";
import { ENVELOPE_SPECS, type EnvelopeType } from "@/lib/letters/layout";

export type { EnvelopeType };
export type PrintMode = "bw" | "color";
export type MailDestination = "domestic" | "eu";

/** All prices in euro cents, incl. VAT. Single source of truth for UI, API and Stripe. */
export const CURRENCY = "EUR";

/** Base shipping prices (1–3 pages A4 90 g/m², B&W, DIN lang window envelope included). */
export const SHIPPING_PRICES_CENTS: Record<ShippingMethod, number> = {
  standard: 495,
  registered: 1195,
};

/** Optional envelopes (default: small DIN lang / C6/5 window envelope, unfolded C4 optional). */
export const ENVELOPE_PRICES_CENTS: Record<EnvelopeType, number> = {
  dl_window: ENVELOPE_SPECS.dl_window.surchargeCents,
  c4_window: ENVELOPE_SPECS.c4_window.surchargeCents,
};

export const INCLUDED_PAGES = 3;
export const MAX_CALCULATOR_PAGES = 20;
export const EXTRA_PAGE_CENTS = 35;
export const COLOR_PER_PAGE_CENTS = 65;

export const DESTINATION_SURCHARGE_CENTS: Record<MailDestination, number> = {
  domestic: 0,
  eu: 150,
};

export const PRO_PRICE_CENTS = 1495;
export const REFERRAL_CREDIT_CENTS = 250;

/** Realistic prepaid mailroom credit bundles (Guthaben / Staffel). */
export const LETTER_BUNDLES = [
  { id: "bundle_10", letters: 10, priceCents: 3950, perLetterCents: 395, savingsPercent: 20 },
  { id: "bundle_25", letters: 25, priceCents: 8725, perLetterCents: 349, savingsPercent: 29 },
] as const;

/** Free email allowance before requiring a small micro-fee, bundle, or Pro plan. */
export const FREE_EMAILS_PER_ACCOUNT = 3;
export const FREE_EMAILS_PER_GUEST = 1;

export const EMAIL_CREDIT_PRICES_CENTS = {
  single: 95, // € 0,95 per e-mail
  bundle_10: 495, // € 4,95 voor 10 e-mails
} as const;

/** Default envelope is small DIN lang window (1–5 sheets); 6+ sheets auto-select C4 A4 flat. */
export function autoEnvelopeForPages(pages: number): EnvelopeType {
  return pages > ENVELOPE_SPECS.dl_window.maxRecommendedPages ? "c4_window" : "dl_window";
}

export interface MailPriceInput {
  method: ShippingMethod;
  envelope?: EnvelopeType;
  pages?: number;
  printMode?: PrintMode;
  destination?: MailDestination;
  discountCents?: number;
  creditCents?: number;
}

export interface MailPriceBreakdown {
  baseCents: number;
  extraPages: number;
  extraPagesCents: number;
  colorCents: number;
  envelope: EnvelopeType;
  envelopeCents: number;
  destinationCents: number;
  subtotalCents: number;
  discountCents: number;
  creditAppliedCents: number;
  totalCents: number;
}

export function calculateMailPrice(input: MailPriceInput): MailPriceBreakdown {
  const pages = Math.max(1, Math.min(MAX_CALCULATOR_PAGES, Math.floor(input.pages ?? 1)));
  const printMode: PrintMode = input.printMode ?? "bw";
  const destination: MailDestination = input.destination ?? "domestic";
  const requestedEnvelope: EnvelopeType = input.envelope ?? autoEnvelopeForPages(pages);
  // Sheets > 5 physically cannot fit cleanly folded inside DIN lang without bursting.
  const envelope: EnvelopeType = pages > ENVELOPE_SPECS.dl_window.maxRecommendedPages ? "c4_window" : requestedEnvelope;

  const baseCents = SHIPPING_PRICES_CENTS[input.method];
  const extraPages = Math.max(0, pages - INCLUDED_PAGES);
  const extraPagesCents = extraPages * EXTRA_PAGE_CENTS;
  const colorCents = printMode === "color" ? pages * COLOR_PER_PAGE_CENTS : 0;
  const envelopeCents = ENVELOPE_PRICES_CENTS[envelope];
  const destinationCents = DESTINATION_SURCHARGE_CENTS[destination];
  const subtotalCents = baseCents + extraPagesCents + colorCents + envelopeCents + destinationCents;

  const discountCents = Math.max(0, Math.min(subtotalCents, Math.floor(input.discountCents ?? 0)));
  const afterDiscount = subtotalCents - discountCents;
  const creditAppliedCents = Math.max(0, Math.min(afterDiscount, Math.floor(input.creditCents ?? 0)));
  const totalCents = Math.max(0, afterDiscount - creditAppliedCents);

  return {
    baseCents,
    extraPages,
    extraPagesCents,
    colorCents,
    envelope,
    envelopeCents,
    destinationCents,
    subtotalCents,
    discountCents,
    creditAppliedCents,
    totalCents,
  };
}

export function shippingAmountCents(method: ShippingMethod): number {
  return SHIPPING_PRICES_CENTS[method];
}

/** NL senders ship with PostNL, DE senders with Deutsche Post. */
export function carrierForCountry(country: Country): Carrier {
  return country === "DE" ? "deutsche_post" : "postnl";
}

export function carrierLabelKey(carrier: Carrier): "orders.carrierPostnl" | "orders.carrierDeutschePost" {
  return carrier === "postnl" ? "orders.carrierPostnl" : "orders.carrierDeutschePost";
}

export function formatMoney(cents: number, locale: "nl" | "de" = "nl"): string {
  return new Intl.NumberFormat(locale === "de" ? "de-DE" : "nl-NL", {
    style: "currency",
    currency: CURRENCY,
  }).format(cents / 100);
}
