import { validDay } from "@/lib/agenda/dates";
import type { TariffCandidate } from "@/lib/postal/deutsche-post/tariff-validation";

/** Explicit mapping of documented variants. Output is untrusted and not a quote. */
export type MappingField = "externalId" | "transport" | "currency" | "grossPrice" | "productFrom" | "productThrough" | "priceFrom" | "priceThrough" | "weightG" | "lengthMm" | "widthMm" | "heightMm";
export type MappingResult = { ok: true; candidate: TariffCandidate } | { ok: false; invalidFields: MappingField[] };

type Raw = Record<string, unknown>;
function field(entry: Raw, keys: readonly string[]): unknown {
  const values = keys.filter((key) => entry[key] !== undefined && entry[key] !== null).map((key) => entry[key]);
  if (!values.length || values.some((value) => value !== values[0])) return undefined;
  return values[0];
}
function text(value: unknown, max: number): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= max && value === value.trim() && !/[\x00-\x1f\x7f]/.test(value) ? value : null;
}
function civilDay(value: unknown, boundary: "start" | "end"): string | null {
  if (typeof value !== "string") return null;
  // Reject offsets, partial days and ambiguous timestamps instead of assuming a zone.
  const expected = boundary === "start" ? /^\d{4}-\d{2}-\d{2}(?:T00:00:00)?$/ : /^\d{4}-\d{2}-\d{2}(?:T23:59:59)?$/;
  if (!expected.test(value)) return null;
  const day = value.slice(0, 10);
  return validDay(day) ? day : null;
}
function quantity(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000 ? value : null;
}
function range(entry: Raw, minKeys: string[], maxKeys: string[]): { min: number; max: number } | null {
  const min = quantity(field(entry, minKeys));
  const max = quantity(field(entry, maxKeys));
  return min !== null && max !== null && min <= max ? { min, max } : null;
}

export function mapProviderCandidate(entry: Raw): MappingResult {
  const externalId = text(field(entry, ["extProductid", "ext_id"]), 100);
  const transport = text(field(entry, ["transport"]), 100);
  const currency = text(field(entry, ["currency"]), 10);
  const rawPrice = field(entry, ["grossprice"]);
  const grossPrice = typeof rawPrice === "number" && Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : null;
  const productFrom = civilDay(field(entry, ["startDate", "startdate"]), "start");
  const productThrough = civilDay(field(entry, ["endDate", "enddate"]), "end");
  const priceFrom = civilDay(field(entry, ["startdatePrice", "startdate_price"]), "start");
  const priceThrough = civilDay(field(entry, ["enddatePrice", "enddate_price"]), "end");
  const weightG = range(entry, ["minWeight", "minweight"], ["maxWeight", "maxweight"]);
  const lengthMm = range(entry, ["minLength", "minlength"], ["maxLength", "maxlength"]);
  const widthMm = range(entry, ["minWidth", "minwidth"], ["maxWidth", "maxwidth"]);
  const heightMm = range(entry, ["minHeight", "minheight"], ["maxHeight", "maxheight"]);
  const values = { externalId, transport, currency, grossPrice, productFrom, productThrough, priceFrom, priceThrough, weightG, lengthMm, widthMm, heightMm };
  const invalidFields = (Object.keys(values) as MappingField[]).filter((key) => values[key] === null);
  if (invalidFields.length || !externalId || !transport || !currency || grossPrice === null || !productFrom || !productThrough || !priceFrom || !priceThrough || !weightG || !lengthMm || !widthMm || !heightMm) return { ok: false, invalidFields };
  return { ok: true, candidate: { externalId, transport, currency, grossPrice, productFrom, productThrough, priceFrom, priceThrough, weightG, lengthMm, widthMm, heightMm } };
}
