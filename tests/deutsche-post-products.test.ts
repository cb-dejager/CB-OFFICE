import test from "node:test";
import assert from "node:assert/strict";
import { checkProductsConnection, ProductsApiError } from "../src/lib/postal/deutsche-post/products";

const catalogue = {
  type: "PwsProducts", date: "11.12.25, 13:46", shortSalesProducts: [{
    productid: "355", extProductname: "Streifbandzeitung", extProductid: "405", transport: "national",
    startDate: "2023-01-01T00:00:00", endDate: "2025-12-31T23:59:59", startdatePrice: "2023-01-01T00:00:00",
    grossprice: 2.68, currency: "EUR", minWeight: 501, maxWeight: 1000,
  }],
};
const code = (expected: string) => (error: unknown) => error instanceof ProductsApiError && error.code === expected;

test("products client sends a read-only fixed request, and returns unselected catalogue data", async () => {
  const fakeFetch: typeof fetch = async (url, init) => {
    assert.equal(url, "https://api-eu.dhl.com/post/de/information/products/v1/products?profile=IM-PARTNER&shortVersion=true");
    assert.equal(init?.method, "GET");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    assert.equal(new Headers(init?.headers).get("dhl-api-key"), "test-key");
    return Response.json(catalogue);
  };
  assert.deepEqual(await checkProductsConnection("test-key", fakeFetch), { count: 1 });
});

test("products client rejects errors, redirects, oversized and malformed responses without leaking secrets", async () => {
  await assert.rejects(checkProductsConnection("", async () => { throw new Error("should not call"); }), code("not_configured"));
  await assert.rejects(checkProductsConnection("test-key", async () => { throw new Error("test-key private"); }), (e: unknown) => code("network_error")(e) && !(e as Error).message.includes("test-key"));
  await assert.rejects(checkProductsConnection("test-key", async () => new Response("denied", { status: 401 })), code("access_denied"));
  await assert.rejects(checkProductsConnection("test-key", async () => new Response(null, { status: 302, headers: { location: "https://example.invalid" } })), code("unexpected_status"));
  await assert.rejects(checkProductsConnection("test-key", async () => new Response("{}", { headers: { "content-type": "text/plain" } })), code("unexpected_content_type"));
  await assert.rejects(checkProductsConnection("test-key", async () => new Response("{}", { headers: { "content-type": "application/json", "content-length": String(9 * 1024 * 1024) } })), code("response_too_large"));
  await assert.rejects(checkProductsConnection("test-key", async () => Response.json({ shortSalesProducts: [null] })), code("unexpected_catalogue"));
  await assert.rejects(checkProductsConnection("test-key", async () => new Response("{", { headers: { "content-type": "application/json" } })), code("invalid_json"));
});

test("products client enforces stream size even without a content length", async () => {
  const bytes = new Uint8Array(8 * 1024 * 1024 + 1);
  await assert.rejects(checkProductsConnection("test-key", async () => new Response(bytes, { headers: { "content-type": "application/json" } })), code("response_too_large"));
});


test("diagnostics classify provider and network failures without exposing sensitive details", async () => {
  for (const [status, expected] of [[403, "access_denied"], [429, "rate_limited"], [500, "provider_error"], [404, "unexpected_status"]] as const) {
    await assert.rejects(checkProductsConnection("test-key", async () => new Response("private body test-key", { status })), (e: unknown) => code(expected)(e) && !(e as Error).message.includes("test-key"));
  }
  await assert.rejects(checkProductsConnection("test-key", async () => { throw new DOMException("private test-key", "TimeoutError"); }), code("timeout"));
});


test("connectivity accepts both documented field naming conventions without claiming price validity", async () => {
  const specShape = { date: "2026-01-01", shortSalesProducts: [{ prodwsid: "1", name: "Brief", ext_id: "2", grossprice: 1.1 }] };
  assert.deepEqual(await checkProductsConnection("test-key", async () => Response.json(specShape)), { count: 1 });
  assert.deepEqual(await checkProductsConnection("test-key", async () => Response.json({ shortSalesProducts: [{ productid: "1" }, { prodwsid: "2" }] })), { count: 2 });
  await assert.rejects(checkProductsConnection("test-key", async () => Response.json({ error: "oops" })), code("unexpected_catalogue"));
});

test("inspection projects only documented display fields without guessing or returning secrets", async () => {
  const { inspectProductsCatalogue, projectProduct } = await import("../src/lib/postal/deutsche-post/products");
  const product = projectProduct({ extProductid: "123", ext_id: "different", extProductname: "Brief", grossprice: "0.95", currency: "EUR", minWeight: 1, minweight: 2, unexpected: "private" });
  assert.equal(product.code, null);
  assert.equal(product.grossPrice, null);
  assert.equal(product.minWeight, null);
  assert.equal(product.name, "Brief");
  assert.ok(!JSON.stringify(product).includes("private"));
  const result = await inspectProductsCatalogue("test-key", async () => Response.json({ shortSalesProducts: Array.from({ length: 201 }, () => ({ ext_id: "2", name: "Brief", grossprice: 1.1, currency: "EUR", maxweight: 20 })) }));
  assert.equal(result.count, 201);
  assert.equal(result.products.length, 200);
  assert.equal(result.truncated, true);
  assert.equal(result.products[0].code, "2");
  assert.equal(result.products[0].grossPrice, 1.1);
  assert.equal(result.products[0].maxWeight, 20);
  assert.equal(projectProduct({ name: "bad\nname", grossprice: -1 }).name, null);
  assert.equal(projectProduct({ grossprice: -1 }).grossPrice, null);
});
