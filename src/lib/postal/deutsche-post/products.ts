import { z } from "zod";

/**
 * Deutsche Post Products API, read-only short catalogue. Server-side only.
 * This module neither selects a product nor purchases stamps or creates a quote.
 * Callers must independently validate product applicability and tariff validity.
 */
const PRODUCTS_URL = "https://api-eu.dhl.com/post/de/information/products/v1/products?profile=IM-PARTNER&shortVersion=true";
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const productSchema = z.object({
  productid: z.string().min(1).max(100),
  extProductid: z.string().min(1).max(100),
  extProductname: z.string().min(1).max(500),
  transport: z.string().min(1).max(100),
  startDate: z.string().min(1).max(50),
  endDate: z.string().min(1).max(50),
  startdatePrice: z.string().min(1).max(50),
  grossprice: z.number().finite().nonnegative(),
  currency: z.string().min(1).max(10),
  minLength: z.number().finite().nonnegative().optional(),
  maxLength: z.number().finite().nonnegative().optional(),
  minWidth: z.number().finite().nonnegative().optional(),
  maxWidth: z.number().finite().nonnegative().optional(),
  minHeight: z.number().finite().nonnegative().optional(),
  maxHeight: z.number().finite().nonnegative().optional(),
  minWeight: z.number().finite().nonnegative().optional(),
  maxWeight: z.number().finite().nonnegative().optional(),
});
const catalogueSchema = z.object({
  type: z.literal("PwsProducts"),
  date: z.string().min(1).max(100),
  shortSalesProducts: z.array(productSchema).max(20_000),
});
export type ProductsCatalogue = z.infer<typeof catalogueSchema>;

export class ProductsApiError extends Error {
  constructor(public readonly code: "not_configured" | "network_error" | "timeout" | "access_denied" | "rate_limited" | "provider_error" | "unexpected_status" | "invalid_response") {
    super(`Deutsche Post products: ${code}`);
  }
}

/** No secrets or response bodies are exposed in errors. No redirects or retries. */
export async function fetchProductsCatalogue(apiKey: string, fetcher: typeof fetch = fetch): Promise<ProductsCatalogue> {
  if (!apiKey || apiKey !== apiKey.trim() || /[\r\n]/.test(apiKey)) throw new ProductsApiError("not_configured");
  let response: Response;
  try {
    response = await fetcher(PRODUCTS_URL, {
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
  if (!/^application\/(?:[\w.+-]*\+)?json(?:\s*;|\s*$)/i.test(response.headers.get("content-type") ?? "")) throw new ProductsApiError("invalid_response");
  const length = response.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_RESPONSE_BYTES)) throw new ProductsApiError("invalid_response");
  if (!response.body) throw new ProductsApiError("invalid_response");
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
        throw new ProductsApiError("invalid_response");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ProductsApiError) throw error;
    throw new ProductsApiError("network_error");
  } finally { reader.releaseLock(); }
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new ProductsApiError("invalid_response"); }
  const result = catalogueSchema.safeParse(parsed);
  if (!result.success) throw new ProductsApiError("invalid_response");
  return result.data;
}
