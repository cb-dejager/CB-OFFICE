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

test("requests only the non-purchase address-zone preview and fetches a bounded provider PNG without credentials", async () => {
  const { previewInternetmarke } = await import("../src/lib/postal/deutsche-post/internetmarke-auth");
  const { createCanvas } = await import("@napi-rs/canvas");
  const png = createCanvas(5, 5).toBuffer("image/png");
  let calls = 0;
  const fetcher: typeof fetch = async (url, init) => {
    calls++;
    if (calls === 1) return Response.json({ access_token: "private-token" });
    if (calls === 2) {
      assert.equal(url, "https://api-eu.dhl.com/post/de/shipping/im/v1/app/shoppingcart/png?validate=true&directCheckout=false");
      assert.equal(init?.method, "POST");
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer private-token");
      assert.deepEqual(JSON.parse(String(init?.body)), { type: "AppShoppingCartPreviewPNGRequest", productCode: 123, voucherLayout: "ADDRESS_ZONE", dpi: "DPI300" });
      return Response.json({ link: "https://pcf-next.tcb.deutschepost.de/PcfExtensionWeb/document?keyphase=3&data=synthetic" });
    }
    assert.equal(url, "https://pcf-next.tcb.deutschepost.de/PcfExtensionWeb/document?keyphase=3&data=synthetic");
    assert.equal(init?.method, "GET");
    assert.equal(init?.redirect, "error");
    assert.equal(new Headers(init?.headers).get("authorization"), null);
    return new Response(new Uint8Array(png), { headers: { "content-type": "image/png" } });
  };
  const result = await previewInternetmarke(credentials, 123, fetcher);
  assert.deepEqual(result, { ok: true, imageBase64: png.toString("base64") });
  assert.equal(calls, 3);
  assert.ok(!JSON.stringify(result).includes("private-token"));
  assert.ok(!JSON.stringify(result).includes("keyphase"));
});

test("preview refuses untrusted hosts, paths, redirects, invalid inputs and image payloads", async () => {
  const { previewInternetmarke } = await import("../src/lib/postal/deutsche-post/internetmarke-auth");
  for (const link of ["http://pcf-next.tcb.deutschepost.de/PcfExtensionWeb/document", "https://pcf-next.tcb.deutschepost.de.evil.invalid/PcfExtensionWeb/document", "https://user@pcf-next.tcb.deutschepost.de/PcfExtensionWeb/document", "https://pcf-next.tcb.deutschepost.de/other", "https://127.0.0.1/PcfExtensionWeb/document", "https://pcf-next.tcb.deutschepost.de:444/PcfExtensionWeb/document"]) {
    let calls = 0;
    const result = await previewInternetmarke(credentials, 123, async () => { calls++; return calls === 1 ? Response.json({ access_token: "private-token" }) : Response.json({ link }); });
    assert.deepEqual(result, { ok: false, reason: "invalid_response" });
    assert.equal(calls, 2);
  }
  assert.deepEqual(await previewInternetmarke(credentials, -1, async () => { throw new Error("should not run"); }), { ok: false, reason: "invalid_input" });
  const link = "https://pcf-next.tcb.deutschepost.de/PcfExtensionWeb/document?data=synthetic";
  for (const bad of [new Response(null, { status: 302, headers: { location: "https://evil.invalid" } }), new Response("not png", { headers: { "content-type": "image/png" } }), new Response("x", { headers: { "content-type": "application/pdf" } })]) {
    let calls = 0;
    const result = await previewInternetmarke(credentials, 123, async () => { calls++; return calls === 1 ? Response.json({ access_token: "private-token" }) : calls === 2 ? Response.json({ link }) : bad; });
    assert.equal(result.ok, false);
  }
});

test("preview enforces declared and streamed size and pixel dimension limits", async () => {
  const { previewInternetmarke } = await import("../src/lib/postal/deutsche-post/internetmarke-auth");
  const header = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(header);
  header.writeUInt32BE(13, 8); header.write("IHDR", 12); header.writeUInt32BE(4097, 16); header.writeUInt32BE(1, 20);
  const responses = [
    new Response("x", { headers: { "content-type": "image/png", "content-length": "2097153" } }),
    new Response(new Uint8Array(2 * 1024 * 1024 + 1), { headers: { "content-type": "image/png" } }),
    new Response(new Uint8Array(header), { headers: { "content-type": "image/png" } }),
  ];
  for (const image of responses) {
    let calls = 0;
    const result = await previewInternetmarke(credentials, 1, async () => ++calls === 1 ? Response.json({ access_token: "token" }) : calls === 2 ? Response.json({ link: "https://pcf-next.tcb.deutschepost.de/PcfExtensionWeb/document" }) : image);
    assert.deepEqual(result, { ok: false, reason: "invalid_response" });
  }
});

test("cart observation uses only the documented read request and returns no provider secrets", async () => {
  const { observeInternetmarkeCart } = await import("../src/lib/postal/deutsche-post/internetmarke-auth");
  let count = 0;
  const result = await observeInternetmarkeCart(credentials, "order_123", async (url, init) => {
    count++;
    if (count === 1) return Response.json({ access_token: "private-token" });
    assert.equal(url, "https://api-eu.dhl.com/post/de/shipping/im/v1/app/shoppingcart/order_123");
    assert.equal(init?.method, "GET");
    assert.equal(init?.body, undefined);
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer private-token");
    return Response.json({ type: "CheckoutShoppingCartAppResponse", link: "https://sensitive.invalid/private", walletBallance: 12345, shoppingCart: { shopOrderId: "order_123", voucherList: [{ voucherId: "id-secret", trackId: "tracking-secret" }] } });
  });
  assert.deepEqual(result, { ok: true, voucherCount: 1 });
  assert.equal(count, 2);
  assert.ok(!JSON.stringify(result).includes("secret"));
});

test("cart observation rejects traversal, mismatch, malformed and inconclusive responses", async () => {
  const { observeInternetmarkeCart } = await import("../src/lib/postal/deutsche-post/internetmarke-auth");
  for (const id of [".", "..", "../user", "https://evil.invalid", "a/b", "a?x", "x".repeat(19), ""]) {
    assert.deepEqual(await observeInternetmarkeCart(credentials, id, async () => { throw new Error("unexpected"); }), { ok: false, reason: "invalid_input" });
  }
  const withResponse = (response: Response): typeof fetch => {
    let calls = 0;
    return async () => ++calls === 1 ? Response.json({ access_token: "private-token" }) : response;
  };
  for (const body of [
    { type: "CheckoutShoppingCartAppResponse", shoppingCart: { shopOrderId: "wrong", voucherList: [{ voucherId: "a" }] } },
    { type: "other", shoppingCart: { shopOrderId: "order1", voucherList: [{ voucherId: "a" }] } },
    { type: "CheckoutShoppingCartAppResponse", shoppingCart: { shopOrderId: "order1", voucherList: [] } },
    { type: "CheckoutShoppingCartAppResponse", shoppingCart: { shopOrderId: "order1", voucherList: [{ voucherId: "\n" }] } },
    { type: "CheckoutShoppingCartAppResponse", shoppingCart: { shopOrderId: "order1", voucherList: Array.from({ length: 101 }, () => ({ voucherId: "a" })) } },
  ]) assert.deepEqual(await observeInternetmarkeCart(credentials, "order1", withResponse(Response.json(body))), { ok: false, reason: "invalid_response" });
  assert.deepEqual(await observeInternetmarkeCart(credentials, "order1", withResponse(new Response(null, { status: 404 }))), { ok: false, reason: "provider_error" });
  assert.deepEqual(await observeInternetmarkeCart(credentials, "order1", withResponse(new Response(null, { status: 302, headers: { location: "https://evil.invalid" } }))), { ok: false, reason: "provider_error" });
  assert.deepEqual(await observeInternetmarkeCart(credentials, "order1", withResponse(new Response("x".repeat(256 * 1024 + 1), { headers: { "content-type": "application/json" } }))), { ok: false, reason: "invalid_response" });
});
