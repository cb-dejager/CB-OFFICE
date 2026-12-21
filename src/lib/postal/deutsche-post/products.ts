import { z } from "zod";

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
export async function checkProductsConnection(apiKey: string, fetcher: typeof fetch = fetch): Promise<{ count: number }> {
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
  return { count: result.data.shortSalesProducts.length };
}
