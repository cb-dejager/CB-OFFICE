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
