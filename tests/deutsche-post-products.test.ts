import test from "node:test";
import assert from "node:assert/strict";
import { fetchProductsCatalogue, ProductsApiError } from "../src/lib/postal/deutsche-post/products";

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
  assert.deepEqual(await fetchProductsCatalogue("test-key", fakeFetch), catalogue);
});

test("products client rejects errors, redirects, oversized and malformed responses without leaking secrets", async () => {
  await assert.rejects(fetchProductsCatalogue("", async () => { throw new Error("should not call"); }), code("not_configured"));
  await assert.rejects(fetchProductsCatalogue("test-key", async () => { throw new Error("test-key private"); }), (e: unknown) => code("unavailable")(e) && !(e as Error).message.includes("test-key"));
  await assert.rejects(fetchProductsCatalogue("test-key", async () => new Response("denied", { status: 401 })), code("unavailable"));
  await assert.rejects(fetchProductsCatalogue("test-key", async () => new Response(null, { status: 302, headers: { location: "https://example.invalid" } })), code("unavailable"));
  await assert.rejects(fetchProductsCatalogue("test-key", async () => new Response("{}", { headers: { "content-type": "text/plain" } })), code("invalid_response"));
  await assert.rejects(fetchProductsCatalogue("test-key", async () => new Response("{}", { headers: { "content-type": "application/json", "content-length": String(9 * 1024 * 1024) } })), code("invalid_response"));
  await assert.rejects(fetchProductsCatalogue("test-key", async () => Response.json({ ...catalogue, shortSalesProducts: [{ ...catalogue.shortSalesProducts[0], grossprice: -1 }] })), code("invalid_response"));
  await assert.rejects(fetchProductsCatalogue("test-key", async () => new Response("{", { headers: { "content-type": "application/json" } })), code("invalid_response"));
});

test("products client enforces stream size even without a content length", async () => {
  const bytes = new Uint8Array(8 * 1024 * 1024 + 1);
  await assert.rejects(fetchProductsCatalogue("test-key", async () => new Response(bytes, { headers: { "content-type": "application/json" } })), code("invalid_response"));
});
