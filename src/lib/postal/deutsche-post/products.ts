import { z } from "zod";
import { mapProviderCandidate, type MappingField } from "@/lib/postal/deutsche-post/provider-mapping";
import { validDay } from "@/lib/agenda/dates";

/**
 * Deutsche Post Products API, read-only short catalogue. Server-side only.
 * This module neither selects a product nor purchases stamps or creates a quote.
 * Callers must independently validate product applicability and tariff validity.
 */
const PRODUCTS_URL = "https://api-eu.dhl.com/post/de/information/products/v1/products?profile=IM-PARTNER&shortVersion=true";
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
// This operation is a connectivity check only: neither the example nor the
// OpenAPI schema guarantees the full set of fields on every catalogue entry.
// Never use this shallow structural check for pricing or product selection.
const catalogueSchema = z.object({
  shortSalesProducts: z.array(z.record(z.string(), z.unknown())).max(20_000),
});

export class ProductsApiError extends Error {
  constructor(public readonly code: "not_configured" | "network_error" | "timeout" | "access_denied" | "rate_limited" | "provider_error" | "unexpected_status" | "unexpected_content_type" | "response_too_large" | "invalid_json" | "unexpected_catalogue") {
    super(`Deutsche Post products: ${code}`);
  }
}

/** No secrets or response bodies are exposed in errors. No redirects or retries. */
async function fetchEntries(apiKey: string, fetcher: typeof fetch, referenceDay?: string): Promise<Record<string, unknown>[]> {
  if (!apiKey || apiKey !== apiKey.trim() || /[\r\n]/.test(apiKey)) throw new ProductsApiError("not_configured");
  if (referenceDay !== undefined && !validDay(referenceDay)) throw new ProductsApiError("unexpected_catalogue");
  const url = referenceDay ? `${PRODUCTS_URL}&date=${referenceDay}` : PRODUCTS_URL;
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "GET", headers: { "dhl-api-key": apiKey, accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    throw new ProductsApiError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network_error");
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new ProductsApiError("access_denied");
    if (response.status === 429) throw new ProductsApiError("rate_limited");
    if (response.status >= 500) throw new ProductsApiError("provider_error");
    throw new ProductsApiError("unexpected_status");
  }
  if (!/^application\/(?:[\w.+-]*\+)?json(?:\s*;|\s*$)/i.test(response.headers.get("content-type") ?? "")) throw new ProductsApiError("unexpected_content_type");
  const length = response.headers.get("content-length");
  if (length !== null && !/^\d+$/.test(length)) throw new ProductsApiError("unexpected_catalogue");
  if (length !== null && Number(length) > MAX_RESPONSE_BYTES) throw new ProductsApiError("response_too_large");
  if (!response.body) throw new ProductsApiError("unexpected_catalogue");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new ProductsApiError("response_too_large");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ProductsApiError) throw error;
    throw new ProductsApiError("network_error");
  } finally { reader.releaseLock(); }
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new ProductsApiError("invalid_json"); }
  const result = catalogueSchema.safeParse(parsed);
  if (!result.success) throw new ProductsApiError("unexpected_catalogue");
  return result.data.shortSalesProducts;
}


export async function checkProductsConnection(apiKey: string, fetcher: typeof fetch = fetch): Promise<{ count: number }> {
  const entries = await fetchEntries(apiKey, fetcher);
  return { count: entries.length };
}

/** Display-only projection. Never use this type for quotes or carrier orders. */
export interface InspectedProduct {
  code: string | null;
  name: string | null;
  transport: string | null;
  grossPrice: number | null;
  currency: string | null;
  startDate: string | null;
  endDate: string | null;
  priceStartDate: string | null;
  priceEndDate: string | null;
  minWeight: number | null;
  maxWeight: number | null;
  mappingInvalidFields: MappingField[];
}

// Do not guess between conflicting aliases or convert strings to numbers.
function textField(entry: Record<string, unknown>, keys: string[], max: number): string | null {
  const present = keys.filter((key) => entry[key] !== undefined && entry[key] !== null).map((key) => entry[key]);
  if (!present.length || present.some((value) => typeof value !== "string" || !value.trim() || value.length > max || /[\x00-\x1f\x7f]/.test(value)) || present.some((value) => value !== present[0])) return null;
  return present[0] as string;
}
function numberField(entry: Record<string, unknown>, keys: string[]): number | null {
  const present = keys.filter((key) => entry[key] !== undefined && entry[key] !== null).map((key) => entry[key]);
  if (!present.length || present.some((value) => typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1_000_000) || present.some((value) => value !== present[0])) return null;
  return present[0] as number;
}
export function projectProduct(entry: Record<string, unknown>): InspectedProduct {
  const mapped = mapProviderCandidate(entry);
  return {
    mappingInvalidFields: mapped.ok ? [] : mapped.invalidFields,
    code: textField(entry, ["extProductid", "ext_id"], 100),
    name: textField(entry, ["extProductname", "name"], 500),
    transport: textField(entry, ["transport"], 100),
    grossPrice: numberField(entry, ["grossprice"]),
    currency: textField(entry, ["currency"], 10),
    startDate: textField(entry, ["startDate", "startdate"], 50),
    endDate: textField(entry, ["endDate", "enddate"], 50),
    priceStartDate: textField(entry, ["startdatePrice", "startdate_price"], 50),
    priceEndDate: textField(entry, ["enddatePrice", "enddate_price"], 50),
    minWeight: numberField(entry, ["minWeight", "minweight"]),
    maxWeight: numberField(entry, ["maxWeight", "maxweight"]),
  };
}
export async function inspectProductsCatalogue(apiKey: string, fetcher: typeof fetch = fetch): Promise<{ count: number; truncated: boolean; products: InspectedProduct[] }> {
  const entries = await fetchEntries(apiKey, fetcher);
  return { count: entries.length, truncated: entries.length > 200, products: entries.slice(0, 200).map(projectProduct) };
}


/** Request-scoped read-only data for an admin dry run, never a pricing source. */
export async function fetchProductsForDay(apiKey: string, referenceDay: string, fetcher: typeof fetch = fetch): Promise<Record<string, unknown>[]> {
  return fetchEntries(apiKey, fetcher, referenceDay);
}
