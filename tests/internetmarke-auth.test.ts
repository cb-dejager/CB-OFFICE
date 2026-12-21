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

test("format inspection sends only auth and a fixed read-only catalogue request", async () => {
  const { inspectInternetmarkeFormats } = await import("../src/lib/postal/deutsche-post/internetmarke-auth");
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    calls.push(String(url));
    if (calls.length === 1) return Response.json({ access_token: "private-token" });
    assert.equal(url, "https://api-eu.dhl.com/post/de/shipping/im/v1/app/catalog?types=PAGE_FORMATS");
    assert.equal(init?.method, "GET");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer private-token");
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    return Response.json({ pageFormats: [{ id: 1, name: "A4", pageType: "REGULARPAGE", isAddressPossible: true, pageLayout: { orientation: "PORTRAIT", size: { x: 210, y: 297 }, labelCount: { labelX: 2, labelY: 3 } }, leaked: "private-token" }, { id: 2, name: "private-secret", pageLayout: {} }] });
  };
  const result = await inspectInternetmarkeFormats(credentials, fetcher);
  assert.equal(calls.length, 2);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.formats[0], { id: 1, name: "A4", pageType: "REGULARPAGE", addressPossible: true, widthMm: 210, heightMm: 297, orientation: "PORTRAIT", columns: 2, rows: 3 });
  assert.equal(result.formats[1].name, null);
  assert.ok(!JSON.stringify(result).includes("private-token"));
  assert.ok(!JSON.stringify(result).includes("private-secret"));
});

test("format inspection fails closed and bounds its response", async () => {
  const { inspectInternetmarkeFormats } = await import("../src/lib/postal/deutsche-post/internetmarke-auth");
  const fetchWith = (response: Response): typeof fetch => {
    let count = 0;
    return async () => ++count === 1 ? Response.json({ access_token: "private-token" }) : response;
  };
  assert.deepEqual(await inspectInternetmarkeFormats(credentials, fetchWith(Response.json({ pageFormats: [null] }))), { ok: false, reason: "invalid_response" });
  assert.deepEqual(await inspectInternetmarkeFormats(credentials, fetchWith(new Response("x".repeat(1024 * 1024 + 1), { headers: { "content-type": "application/json" } }))), { ok: false, reason: "invalid_response" });
  assert.deepEqual(await inspectInternetmarkeFormats(credentials, fetchWith(new Response("private-token", { status: 401 }))), { ok: false, reason: "access_denied" });
  const many = await inspectInternetmarkeFormats(credentials, fetchWith(Response.json({ pageFormats: Array.from({ length: 201 }, () => ({ name: "A4" })) })));
  assert.equal(many.ok, true);
  if (many.ok) { assert.equal(many.count, 201); assert.equal(many.formats.length, 200); assert.equal(many.truncated, true); }
});
