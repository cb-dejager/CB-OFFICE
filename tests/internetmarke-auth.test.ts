import test from "node:test";
import assert from "node:assert/strict";
import { testInternetmarkeAuthentication, type InternetmarkeCredentials } from "../src/lib/postal/deutsche-post/internetmarke-auth";

const credentials: InternetmarkeCredentials = { clientId: "test-id", clientSecret: "private-secret", username: "test@example.invalid", password: "p&ss+word" };
test("only performs the documented token request and never returns token or credentials", async () => {
  const fetcher: typeof fetch = async (url, options) => {
    assert.equal(url, "https://api-eu.dhl.com/post/de/shipping/im/v1/user");
    assert.equal(options?.method, "POST");
    assert.equal(options?.redirect, "error");
    assert.equal(options?.cache, "no-store");
    assert.equal(new Headers(options?.headers).get("content-type"), "application/x-www-form-urlencoded");
    const body = options?.body as URLSearchParams;
    assert.deepEqual(Object.fromEntries(body), { grant_type: "client_credentials", client_id: "test-id", client_secret: "private-secret", username: "test@example.invalid", password: "p&ss+word" });
    return Response.json({ access_token: "private-token", walletBalance: 12345 });
  };
  assert.deepEqual(await testInternetmarkeAuthentication(credentials, fetcher), { ok: true });
});

test("refuses missing credentials and classifies failures without leaking content", async () => {
  const never: typeof fetch = async () => { throw new Error("unexpected"); };
  assert.deepEqual(await testInternetmarkeAuthentication({ ...credentials, password: null }, never), { ok: false, reason: "not_configured" });
  assert.deepEqual(await testInternetmarkeAuthentication({ ...credentials, password: "x".repeat(23) }, never), { ok: false, reason: "not_configured" });
  assert.deepEqual(await testInternetmarkeAuthentication(credentials, async () => { throw new Error("private-secret"); }), { ok: false, reason: "network_error" });
  assert.deepEqual(await testInternetmarkeAuthentication(credentials, async () => new Response("private-secret", { status: 401 })), { ok: false, reason: "access_denied" });
  assert.deepEqual(await testInternetmarkeAuthentication(credentials, async () => new Response("error", { status: 429 })), { ok: false, reason: "provider_error" });
  assert.deepEqual(await testInternetmarkeAuthentication(credentials, async () => Response.json({ token: "fake" })), { ok: false, reason: "invalid_response" });
  assert.deepEqual(await testInternetmarkeAuthentication(credentials, async () => new Response("x".repeat(64 * 1024 + 1), { headers: { "content-type": "application/json" } })), { ok: false, reason: "invalid_response" });
});
