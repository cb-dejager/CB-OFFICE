/** Authentication and read-only catalogue access, server-side only. */
export type InternetmarkeErrorReason = "not_configured" | "network_error" | "access_denied" | "provider_error" | "invalid_response";
export type InternetmarkeAuthResult = { ok: true } | { ok: false; reason: InternetmarkeErrorReason };
export type InternetmarkeCredentials = { clientId: string | null; clientSecret: string | null; username: string | null; password: string | null };
const AUTH_URL = "https://api-eu.dhl.com/post/de/shipping/im/v1/user";
const CATALOGUE_URL = "https://api-eu.dhl.com/post/de/shipping/im/v1/app/catalog?types=PAGE_FORMATS";
const AUTH_LIMIT = 64 * 1024;
const CATALOGUE_LIMIT = 1024 * 1024;

type Result<T> = { ok: true; value: T } | { ok: false; reason: InternetmarkeErrorReason };
async function readProviderJson(response: Response, maxBytes: number): Promise<Result<unknown>> {
  if (response.status === 401 || response.status === 403) return { ok: false, reason: "access_denied" };
  if (!response.ok) return { ok: false, reason: "provider_error" };
  if (!/^application\/(?:[\w.+-]*\+)?json(?:\s*;|\s*$)/i.test(response.headers.get("content-type") ?? "") || !response.body) return { ok: false, reason: "invalid_response" };
  const declared = response.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) return { ok: false, reason: "invalid_response" };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel().catch(() => undefined); return { ok: false, reason: "invalid_response" }; }
      chunks.push(value);
    }
  } catch { return { ok: false, reason: "network_error" }; }
  finally { reader.releaseLock(); }
  try { return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown }; }
  catch { return { ok: false, reason: "invalid_response" }; }
}

/** Token is only held for the duration of the server-side request. Never return it to a browser. */
async function getInternetmarkeToken(credentials: InternetmarkeCredentials, fetcher: typeof fetch): Promise<Result<string>> {
  const { clientId, clientSecret, username, password } = credentials;
  if (!clientId || !clientSecret || !username || !password || password.length > 22 || [clientId, clientSecret, username, password].some((value) => /[\x00-\x1f\x7f]/.test(value))) return { ok: false, reason: "not_configured" };
  let response: Response;
  try {
    response = await fetcher(AUTH_URL, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret, username, password }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    });
  } catch { return { ok: false, reason: "network_error" }; }
  const json = await readProviderJson(response, AUTH_LIMIT);
  if (!json.ok) return json;
  const value = json.value;
  if (!value || typeof value !== "object" || !("access_token" in value) || typeof value.access_token !== "string" || value.access_token.length < 1 || value.access_token.length > 8192 || !/^[A-Za-z0-9._~+/=-]+$/.test(value.access_token)) return { ok: false, reason: "invalid_response" };
  return { ok: true, value: value.access_token };
}

/** Only authentication; no stamp purchase. */
export async function testInternetmarkeAuthentication(credentials: InternetmarkeCredentials, fetcher: typeof fetch = fetch): Promise<InternetmarkeAuthResult> {
  const result = await getInternetmarkeToken(credentials, fetcher);
  return result.ok ? { ok: true } : result;
}

export type PageFormatInfo = {
  id: number | null; name: string | null; pageType: string | null; addressPossible: boolean | null;
  widthMm: number | null; heightMm: number | null; orientation: string | null;
  columns: number | null; rows: number | null;
};
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown): string | null => typeof value === "string" && value.length > 0 && value.length <= 300 && !/[\x00-\x1f\x7f]/.test(value) ? value : null;
const quantity = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 10_000 ? value : null;
const positiveInt = (value: unknown): number | null => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 1_000_000 ? value : null;

/** Read-only format inspection. These values do not certify physical window fit. */
export async function inspectInternetmarkeFormats(credentials: InternetmarkeCredentials, fetcher: typeof fetch = fetch): Promise<{ ok: true; count: number; truncated: boolean; formats: PageFormatInfo[] } | { ok: false; reason: InternetmarkeErrorReason }> {
  const auth = await getInternetmarkeToken(credentials, fetcher);
  if (!auth.ok) return auth;
  let response: Response;
  try {
    response = await fetcher(CATALOGUE_URL, { method: "GET", headers: { accept: "application/json", authorization: `Bearer ${auth.value}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) });
  } catch { return { ok: false, reason: "network_error" }; }
  const json = await readProviderJson(response, CATALOGUE_LIMIT);
  if (!json.ok) return json;
  const entries = object(json.value).pageFormats;
  if (!Array.isArray(entries) || entries.length > 5000 || entries.some((entry) => !entry || typeof entry !== "object" || Array.isArray(entry))) return { ok: false, reason: "invalid_response" };
  // Do not reflect any credentials or bearer token even if a provider error is
  // accidentally shaped like a format catalogue.
  const sensitive = [auth.value, credentials.clientId, credentials.clientSecret, credentials.username, credentials.password].filter((value): value is string => Boolean(value));
  const safeText = (value: unknown): string | null => {
    const clean = text(value);
    return clean && !sensitive.some((secret) => clean.includes(secret)) ? clean : null;
  };
  const formats = entries.slice(0, 200).map((entry: unknown): PageFormatInfo => {
    const item = object(entry);
    const layout = object(item.pageLayout);
    const size = object(layout.size);
    const count = object(layout.labelCount);
    return { id: positiveInt(item.id), name: safeText(item.name), pageType: safeText(item.pageType), addressPossible: typeof item.isAddressPossible === "boolean" ? item.isAddressPossible : null, widthMm: quantity(size.x), heightMm: quantity(size.y), orientation: safeText(layout.orientation), columns: positiveInt(count.labelX), rows: positiveInt(count.labelY) };
  });
  return { ok: true, count: entries.length, truncated: entries.length > 200, formats };
}

const PREVIEW_URL = "https://api-eu.dhl.com/post/de/shipping/im/v1/app/shoppingcart/png?validate=true&directCheckout=false";
const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;

/**
 * Request only the provider's documented validate/preview operation; it does
 * not provide addresses and cannot switch to a purchase request. The returned
 * provider URL remains server-side. Output is an unverified, non-postage preview.
 */
export async function previewInternetmarke(credentials: InternetmarkeCredentials, productCode: number, fetcher: typeof fetch = fetch): Promise<{ ok: true; imageBase64: string } | { ok: false; reason: InternetmarkeErrorReason | "invalid_input" }> {
  if (!Number.isSafeInteger(productCode) || productCode < 1 || productCode > 2_147_483_647) return { ok: false, reason: "invalid_input" };
  const auth = await getInternetmarkeToken(credentials, fetcher);
  if (!auth.ok) return auth;
  let response: Response;
  try {
    response = await fetcher(PREVIEW_URL, {
      method: "POST", headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${auth.value}` },
      body: JSON.stringify({ type: "AppShoppingCartPreviewPNGRequest", productCode, voucherLayout: "ADDRESS_ZONE", dpi: "DPI300" }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    });
  } catch { return { ok: false, reason: "network_error" }; }
  const result = await readProviderJson(response, 64 * 1024);
  if (!result.ok) return result;
  const link = object(result.value).link;
  if (typeof link !== "string" || link.length > 4096) return { ok: false, reason: "invalid_response" };
  let url: URL;
  try { url = new URL(link); } catch { return { ok: false, reason: "invalid_response" }; }
  // Exact documented host and path; never follow redirects or forward credentials.
  // Other provider delivery hosts/formats require explicit review before use.
  if (url.protocol !== "https:" || url.hostname !== "pcf-next.tcb.deutschepost.de" || url.port || url.username || url.password || url.pathname !== "/PcfExtensionWeb/document" || url.hash) return { ok: false, reason: "invalid_response" };
  let image: Response;
  try { image = await fetcher(url.href, { method: "GET", headers: { accept: "image/png" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) }); }
  catch { return { ok: false, reason: "network_error" }; }
  if (!image.ok) return { ok: false, reason: "provider_error" };
  if (!/^image\/png(?:\s*;|\s*$)/i.test(image.headers.get("content-type") ?? "") || !image.body) return { ok: false, reason: "invalid_response" };
  const declared = image.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_PREVIEW_BYTES)) return { ok: false, reason: "invalid_response" };
  const reader = image.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_PREVIEW_BYTES) { await reader.cancel().catch(() => undefined); return { ok: false, reason: "invalid_response" }; }
      chunks.push(value);
    }
  } catch { return { ok: false, reason: "network_error" }; }
  finally { reader.releaseLock(); }
  const bytes = Buffer.concat(chunks);
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(pngSignature) || bytes.readUInt32BE(8) !== 13 || bytes.toString("ascii", 12, 16) !== "IHDR") return { ok: false, reason: "invalid_response" };
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (!width || !height || width > 4096 || height > 4096 || width * height > 8_000_000) return { ok: false, reason: "invalid_response" };
  return { ok: true, imageBase64: bytes.toString("base64") };
}

/**
 * Experimental, read-only observation of a previously recorded provider cart.
 * It is not proof of payment, ownership, label validity, or absence of purchase.
 * Never fetch links, expose provider data, change job state, or retry checkout.
 */
export async function observeInternetmarkeCart(credentials: InternetmarkeCredentials, cartId: string, fetcher: typeof fetch = fetch): Promise<{ ok: true; voucherCount: number } | { ok: false; reason: InternetmarkeErrorReason | "invalid_input" }> {
  // A strict subset of provider IDs also excludes path traversal and URL syntax.
  if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,17}$/.test(cartId)) return { ok: false, reason: "invalid_input" };
  const auth = await getInternetmarkeToken(credentials, fetcher);
  if (!auth.ok) return auth;
  let response: Response;
  try {
    response = await fetcher(`https://api-eu.dhl.com/post/de/shipping/im/v1/app/shoppingcart/${encodeURIComponent(cartId)}`, {
      method: "GET", headers: { accept: "application/json", authorization: `Bearer ${auth.value}` },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    });
  } catch { return { ok: false, reason: "network_error" }; }
  // A 404, denial, network failure or malformed response is inconclusive, not
  // evidence that checkout did not happen or that a fresh attempt is safe.
  const json = await readProviderJson(response, 256 * 1024);
  if (!json.ok) return json;
  const data = object(json.value);
  const cart = object(data.shoppingCart);
  const vouchers = cart.voucherList;
  if (data.type !== "CheckoutShoppingCartAppResponse" || cart.shopOrderId !== cartId || !Array.isArray(vouchers) || vouchers.length < 1 || vouchers.length > 100 || vouchers.some((voucher) => {
    const id = object(voucher).voucherId;
    return typeof id !== "string" || id.length < 1 || id.length > 100 || !/^[\x21-\x7e]+$/.test(id);
  })) return { ok: false, reason: "invalid_response" };
  return { ok: true, voucherCount: vouchers.length };
}
