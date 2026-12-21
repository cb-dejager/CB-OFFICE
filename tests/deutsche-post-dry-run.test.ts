import test from "node:test";
import assert from "node:assert/strict";
import { dryRunProduct } from "../src/lib/postal/deutsche-post/tariff-dry-run";

const product = { extProductid: "123", transport: "national", currency: "EUR", grossprice: 1.1, startDate: "2026-01-01T00:00:00", endDate: "2026-12-31T23:59:59", startdatePrice: "2026-01-01T00:00:00", enddatePrice: "2026-12-31T23:59:59", minWeight: 1, maxWeight: 20, minLength: 140, maxLength: 235, minWidth: 90, maxWidth: 125, minHeight: 0, maxHeight: 5 };
const input = { apiKey: "synthetic-secret", externalId: "123", shipment: { weightG: 20, lengthMm: 235, widthMm: 125, heightMm: 5 } };
const clock = () => new Date("2026-06-15T10:00:00Z");
const makeFetch = (entries: unknown[]): typeof fetch => async (url, init) => {
  assert.equal(url, "https://api-eu.dhl.com/post/de/information/products/v1/products?profile=IM-PARTNER&shortVersion=true&date=2026-06-15");
  assert.equal(init?.method, "GET");
  assert.equal(new Headers(init?.headers).get("dhl-api-key"), "synthetic-secret");
  return Response.json({ shortSalesProducts: entries });
};

test("dry run requests the Berlin reference date and validates a synthetic record", async () => {
  const result = await dryRunProduct(input, { clock, fetcher: makeFetch([product]) });
  assert.deepEqual(result, { ok: true, referenceDay: "2026-06-15", postageGrossCents: 110, externalId: "123" });
  assert.ok(!JSON.stringify(result).includes("synthetic-secret"));
});

test("dry run fails closed for missing fields, conflicts, duplicate IDs and midnight", async () => {
  assert.deepEqual(await dryRunProduct(input, { clock, fetcher: makeFetch([{ ...product, enddatePrice: undefined }]) }), { ok: false, reason: "missing_fields", invalidFields: ["priceThrough"], referenceDay: "2026-06-15" });
  assert.deepEqual(await dryRunProduct(input, { clock, fetcher: makeFetch([{ ...product, ext_id: "456" }]) }), { ok: false, reason: "missing_fields", invalidFields: ["externalId"], referenceDay: "2026-06-15" });
  assert.deepEqual(await dryRunProduct(input, { clock, fetcher: makeFetch([product, product]) }), { ok: false, reason: "ambiguous_product", referenceDay: "2026-06-15" });
  assert.deepEqual(await dryRunProduct(input, { clock, fetcher: makeFetch([]) }), { ok: false, reason: "unreviewed_product", referenceDay: "2026-06-15" });
  const times = [new Date("2026-06-15T21:59:00Z"), new Date("2026-06-15T22:01:00Z")];
  assert.deepEqual(await dryRunProduct(input, { clock: () => times.shift()!, fetcher: makeFetch([product]) }), { ok: false, reason: "stale_catalogue", referenceDay: "2026-06-15" });
});
