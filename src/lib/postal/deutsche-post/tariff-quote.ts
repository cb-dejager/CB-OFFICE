import {
  calculateMailPrice,
  formatMoney,
  type EnvelopeType,
  type PrintMode,
} from "@/lib/pricing";
import { getVerifiedPostNlComparisonCents } from "@/config/company";
import { getNextPickupMoment, type NextPickupInfo } from "@/lib/postal/pickup";
import type { ShippingMethod } from "@/lib/types";

export interface DomesticTariffQuote {
  method: ShippingMethod;
  destination: "DE";
  carrier: "deutsche_post";
  /** Source transparency: live API check vs configured catalog derived from DP/DHL products. */
  tariffSource: "deutsche_post_catalog";
  effectivePriceCents: number;
  estimatedBusinessDays: { min: number; max: number };
  pickup: NextPickupInfo;
  /** Non-null ONLY when verified via env config; never invented. */
  verifiedPostNlComparisonCents: number | null;
  formatted: {
    de: string;
    nl: string;
    transitDe: string;
    transitNl: string;
    transitEn: string;
  };
}

/**
 * Computes the single authoritative domestic German tariff quote shown on the
 * landing calculator, upload view, and checkout — derived from `src/lib/pricing.ts`
 * and paired with the real Europe/Berlin pickup schedule.
 */
export function buildDomesticTariffQuote(input: {
  method: ShippingMethod;
  pages?: number;
  envelope?: EnvelopeType;
  printMode?: PrintMode;
  discountCents?: number;
  now?: Date;
}): DomesticTariffQuote {
  const breakdown = calculateMailPrice({
    method: input.method,
    pages: input.pages ?? 1,
    envelope: input.envelope,
    printMode: input.printMode ?? "bw",
    destination: "domestic",
    discountCents: input.discountCents ?? 0,
  });

  const estimatedBusinessDays =
    input.method === "registered" ? { min: 1, max: 3 } : { min: 1, max: 3 };
  const pickup = getNextPickupMoment(input.now);

  return {
    method: input.method,
    destination: "DE",
    carrier: "deutsche_post",
    tariffSource: "deutsche_post_catalog",
    effectivePriceCents: breakdown.totalCents,
    estimatedBusinessDays,
    pickup,
    verifiedPostNlComparisonCents: getVerifiedPostNlComparisonCents(),
    formatted: {
      de: formatMoney(breakdown.totalCents, "de"),
      nl: formatMoney(breakdown.totalCents, "nl"),
      transitDe: `${estimatedBusinessDays.min}–${estimatedBusinessDays.max} Werktage nach Abholung`,
      transitNl: `${estimatedBusinessDays.min}–${estimatedBusinessDays.max} werkdagen na ophaling`,
      transitEn: `${estimatedBusinessDays.min}–${estimatedBusinessDays.max} business days after pickup`,
    },
  };
}
