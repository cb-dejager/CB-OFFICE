import type Stripe from "stripe";
import {
  COLOR_PER_PAGE_CENTS,
  CURRENCY,
  DESTINATION_SURCHARGE_CENTS,
  ENVELOPE_PRICES_CENTS,
  EXTRA_PAGE_CENTS,
  LETTER_BUNDLES,
  PRO_PRICE_CENTS,
  SHIPPING_PRICES_CENTS,
} from "@/lib/pricing";

export interface CatalogItemSpec {
  lookupKey: string;
  name: string;
  description: string;
  unitAmount: number;
  recurring?: { interval: "month" };
}

/** Single canonical Stripe catalog mirrored directly from `src/lib/pricing.ts`. */
export const STRIPE_CATALOG_ITEMS: readonly CatalogItemSpec[] = [
  {
    lookupKey: "postai_standard_v1",
    name: "PostAI Standardbrief (Deutsche Post)",
    description: "1–3 pagina's A4 (90 g/m²), zwart-wit, kleine DIN lang vensterenvelop & porto inbegrepen.",
    unitAmount: SHIPPING_PRICES_CENTS.standard,
  },
  {
    lookupKey: "postai_registered_v1",
    name: "PostAI Aangetekend (Einschreiben Einwurf)",
    description: "Met track & trace, afleverbewijs, kleine DIN lang vensterenvelop & porto inbegrepen.",
    unitAmount: SHIPPING_PRICES_CENTS.registered,
  },
  {
    lookupKey: "postai_c4_window_v1",
    name: "PostAI C4 A4-vensterenvelop (ongevouwen)",
    description: "Toeslag voor ongevouwen verzending in een grote C4 A4-vensterenvelop.",
    unitAmount: ENVELOPE_PRICES_CENTS.c4_window,
  },
  {
    lookupKey: "postai_extra_page_v1",
    name: "PostAI Extra pagina (A4)",
    description: "Per extra pagina boven de 3 inbegrepen pagina's.",
    unitAmount: EXTRA_PAGE_CENTS,
  },
  {
    lookupKey: "postai_color_page_v1",
    name: "PostAI Kleurendruk toeslag (per pagina)",
    description: "Full-colour laserprint op 90 g/m² papier.",
    unitAmount: COLOR_PER_PAGE_CENTS,
  },
  {
    lookupKey: "postai_eu_surcharge_v1",
    name: "PostAI Bestemming EU / NL toeslag",
    description: "Grensoverschrijdend porto buiten Duitsland.",
    unitAmount: DESTINATION_SURCHARGE_CENTS.eu,
  },
  {
    lookupKey: "postai_bundle_10_v1",
    name: "PostAI 10-brieven tegoedpakket (Guthaben)",
    description: "Prepaid bundel van 10 brieven, onbeperkt geldig.",
    unitAmount: LETTER_BUNDLES[0].priceCents,
  },
  {
    lookupKey: "postai_bundle_25_v1",
    name: "PostAI 25-brieven zakelijk pakket (Guthaben)",
    description: "Prepaid bundel van 25 brieven, onbeperkt geldig.",
    unitAmount: LETTER_BUNDLES[1].priceCents,
  },
  {
    lookupKey: "postai_pro_monthly_v1",
    name: "PostAI Pro abonnement",
    description: "Maandelijks opzegbaar: onbeperkt AI-brieven, e-mailtegoed en directe verzending.",
    unitAmount: PRO_PRICE_CENTS,
    recurring: { interval: "month" },
  },
];

export interface StripeCatalogSyncResult {
  created: string[];
  existing: string[];
  promoCodes: Array<{ code: string; status: "created" | "existing" }>;
}

/**
 * Idempotently mirrors the CB-OFFICE product/price catalog and New Year
 * promotion code (`NIEUWJAAR2027`) into Stripe using stable `lookup_key`s.
 */
export async function syncCatalogToStripe(stripe: Stripe): Promise<StripeCatalogSyncResult> {
  const created: string[] = [];
  const existing: string[] = [];

  const lookupKeys = STRIPE_CATALOG_ITEMS.map((item) => item.lookupKey);
  const currentPrices = await stripe.prices.list({
    lookup_keys: lookupKeys,
    active: true,
    limit: 100,
  });
  const byKey = new Map(
    currentPrices.data.filter((p) => p.lookup_key).map((p) => [p.lookup_key!, p]),
  );

  for (const item of STRIPE_CATALOG_ITEMS) {
    if (byKey.has(item.lookupKey)) {
      existing.push(item.lookupKey);
      continue;
    }
    const product = await stripe.products.create({
      name: item.name,
      description: item.description,
      metadata: { postai_lookup_key: item.lookupKey },
    });
    await stripe.prices.create({
      product: product.id,
      currency: CURRENCY.toLowerCase(),
      unit_amount: item.unitAmount,
      lookup_key: item.lookupKey,
      ...(item.recurring ? { recurring: item.recurring } : {}),
    });
    created.push(item.lookupKey);
  }

  // Ensure New Year 2027 promotion code exists idempotently.
  const promoCodes: Array<{ code: string; status: "created" | "existing" }> = [];
  const existingPromo = await stripe.promotionCodes.list({ code: "NIEUWJAAR2027", limit: 1 });
  if (existingPromo.data.length > 0) {
    promoCodes.push({ code: "NIEUWJAAR2027", status: "existing" });
  } else {
    const coupon = await stripe.coupons.create({
      name: "Nieuwjaar 2027 (10% korting)",
      percent_off: 10,
      duration: "once",
      metadata: { campaign: "nieuwjaar_2027" },
    });
    await stripe.promotionCodes.create({
      promotion: { type: "coupon", coupon: coupon.id },
      code: "NIEUWJAAR2027",
    });
    promoCodes.push({ code: "NIEUWJAAR2027", status: "created" });
  }

  return { created, existing, promoCodes };
}
