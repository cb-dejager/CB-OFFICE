/** Authentication probe only. It never purchases postage and never returns a token. */
export type InternetmarkeAuthResult = { ok: true } | { ok: false; reason: "not_configured" | "network_error" | "access_denied" | "provider_error" | "invalid_response" };
export type InternetmarkeCredentials = { clientId: string | null; clientSecret: string | null; username: string | null; password: string | null };
const URL = "https://api-eu.dhl.com/post/de/shipping/im/v1/user";
const MAX_BYTES = 64 * 1024;

export async function testInternetmarkeAuthentication(credentials: InternetmarkeCredentials, fetcher: typeof fetch = fetch): Promise<InternetmarkeAuthResult> {
  const { clientId, clientSecret, username, password } = credentials;
  if (!clientId || !clientSecret || !username || !password || password.length > 22 || [clientId, clientSecret, username, password].some((value) => /[\x00-\x1f\x7f]/.test(value))) return { ok: false, reason: "not_configured" };
  let response: Response;
  try {
    response = await fetcher(URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret, username, password }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    });
  } catch { return { ok: false, reason: "network_error" }; }
  if (response.status === 401 || response.status === 403) return { ok: false, reason: "access_denied" };
  if (!response.ok) return { ok: false, reason: "provider_error" };
  if (!/^application\/(?:[\w.+-]*\+)?json(?:\s*;|\s*$)/i.test(response.headers.get("content-type") ?? "") || !response.body) return { ok: false, reason: "invalid_response" };
  const declared = response.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_BYTES)) return { ok: false, reason: "invalid_response" };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel().catch(() => undefined); return { ok: false, reason: "invalid_response" }; }
      chunks.push(value);
    }
  } catch { return { ok: false, reason: "network_error" }; }
  finally { reader.releaseLock(); }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || !("access_token" in value) || typeof value.access_token !== "string" || value.access_token.length < 1 || value.access_token.length > 8192 || /[\x00-\x1f\x7f]/.test(value.access_token)) return { ok: false, reason: "invalid_response" };
    return { ok: true };
  } catch { return { ok: false, reason: "invalid_response" }; }
}
