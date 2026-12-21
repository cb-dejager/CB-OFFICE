import { validDay } from "@/lib/agenda/dates";
import { dispatchDateWindow } from "@/lib/postal/schedule";

/**
 * Experimental, offline candidate validation; not a checkout quote or evidence of
 * provider applicability. Caller-supplied mapping and reference metadata need
 * independent review and trusted provenance before any production use.
 */
export type Shipment = { weightG: number; lengthMm: number; widthMm: number; heightMm: number };
export type TariffCandidate = {
  externalId: string;
  transport: string;
  currency: string;
  grossPrice: number;
  productFrom: string;
  productThrough: string;
  priceFrom: string;
  priceThrough: string;
  weightG: { min: number; max: number };
  lengthMm: { min: number; max: number };
  widthMm: { min: number; max: number };
  heightMm: { min: number; max: number };
};
export type TariffValidationResult =
  | { ok: true; postageGrossCents: number; externalId: string; referenceDay: string }
  | { ok: false; reason: "invalid_input" | "stale_catalogue" | "unreviewed_product" | "ambiguous_product" | "incomplete_product" | "not_applicable" | "invalid_price" };

const MAX_CATALOGUE_AGE_MS = 15 * 60 * 1000;
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const validQuantity = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000;
const validRange = (range: { min: number; max: number } | null | undefined) =>
  !!range && validQuantity(range.min) && validQuantity(range.max) && range.min <= range.max;

/** Dates are civil days, not ambiguous timestamps. Missing ends fail closed. */
export function validateTariffCandidate(input: {
  products: readonly TariffCandidate[];
  reviewedExternalId: string;
  catalogueReferenceDay: string;
  retrievedAt: Date;
  shipment: Shipment;
  now: Date;
}): TariffValidationResult {
  const { products, reviewedExternalId, catalogueReferenceDay, retrievedAt, shipment, now } = input;
  if (!Array.isArray(products) || !idPattern.test(reviewedExternalId) || !validDay(catalogueReferenceDay) || !(now instanceof Date) || !(retrievedAt instanceof Date) || !Number.isFinite(now.getTime()) || !Number.isFinite(retrievedAt.getTime()) || !shipment || ![shipment.weightG, shipment.lengthMm, shipment.widthMm, shipment.heightMm].every(validQuantity) || !shipment.weightG || !shipment.lengthMm || !shipment.widthMm || !shipment.heightMm) return { ok: false, reason: "invalid_input" };
  const age = now.getTime() - retrievedAt.getTime();
  // The current-day Products endpoint does not prove tariffs for a future dispatch.
  if (age < 0 || age > MAX_CATALOGUE_AGE_MS || dispatchDateWindow(now).min !== catalogueReferenceDay || dispatchDateWindow(retrievedAt).min !== catalogueReferenceDay) return { ok: false, reason: "stale_catalogue" };
  const matches = products.filter((product) => product && product.externalId === reviewedExternalId);
  if (!matches.length) return { ok: false, reason: "unreviewed_product" };
  if (matches.length !== 1) return { ok: false, reason: "ambiguous_product" };
  const product = matches[0];
  if (!product || product.transport !== "national" || product.currency !== "EUR" || ![product.productFrom, product.productThrough, product.priceFrom, product.priceThrough].every((day) => typeof day === "string" && validDay(day)) || product.productFrom > product.productThrough || product.priceFrom > product.priceThrough || !validRange(product.weightG) || !validRange(product.lengthMm) || !validRange(product.widthMm) || !validRange(product.heightMm)) return { ok: false, reason: "incomplete_product" };
  if (catalogueReferenceDay < product.productFrom || catalogueReferenceDay > product.productThrough || catalogueReferenceDay < product.priceFrom || catalogueReferenceDay > product.priceThrough || shipment.weightG < product.weightG.min || shipment.weightG > product.weightG.max || shipment.lengthMm < product.lengthMm.min || shipment.lengthMm > product.lengthMm.max || shipment.widthMm < product.widthMm.min || shipment.widthMm > product.widthMm.max || shipment.heightMm < product.heightMm.min || shipment.heightMm > product.heightMm.max) return { ok: false, reason: "not_applicable" };
  // Accept only values that represent an exact whole number of euro cents.
  const cents = product.grossPrice * 100;
  if (typeof product.grossPrice !== "number" || !Number.isFinite(cents) || cents <= 0 || cents > 100_000_000 || Math.abs(cents - Math.round(cents)) > 1e-8 || !Number.isSafeInteger(Math.round(cents))) return { ok: false, reason: "invalid_price" };
  return { ok: true, postageGrossCents: Math.round(cents), externalId: reviewedExternalId, referenceDay: catalogueReferenceDay };
}
