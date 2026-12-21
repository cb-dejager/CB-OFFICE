import test from "node:test";
import assert from "node:assert/strict";
import { validateTariffCandidate, type TariffCandidate } from "../src/lib/postal/deutsche-post/tariff-validation";

const product: TariffCandidate = { externalId: "test-1", transport: "national", currency: "EUR", grossPrice: 1.1, productFrom: "2026-01-01", productThrough: "2026-12-31", priceFrom: "2026-01-01", priceThrough: "2026-12-31", weightG: { min: 1, max: 20 }, lengthMm: { min: 140, max: 235 }, widthMm: { min: 90, max: 125 }, heightMm: { min: 1, max: 5 } };
const input = () => ({ products: [product], reviewedExternalId: "test-1", catalogueReferenceDay: "2026-06-15", retrievedAt: new Date("2026-06-15T09:55:00Z"), now: new Date("2026-06-15T10:00:00Z"), shipment: { weightG: 20, lengthMm: 235, widthMm: 125, heightMm: 5 } });

test("offline candidate gate returns integer cents only for a complete matching record", () => {
  assert.deepEqual(validateTariffCandidate(input()), { ok: true, postageGrossCents: 110, externalId: "test-1", referenceDay: "2026-06-15" });
  for (const price of [0, -1, NaN, Infinity, 1.234]) assert.deepEqual(validateTariffCandidate({ ...input(), products: [{ ...product, grossPrice: price }] }), { ok: false, reason: "invalid_price" });
});

test("candidate gate rejects stale, future, wrong-day and ambiguous catalogue data", () => {
  assert.deepEqual(validateTariffCandidate({ ...input(), retrievedAt: new Date("2026-06-15T09:44:59Z") }), { ok: false, reason: "stale_catalogue" });
  assert.deepEqual(validateTariffCandidate({ ...input(), retrievedAt: new Date("2026-06-15T10:01:00Z") }), { ok: false, reason: "stale_catalogue" });
  assert.deepEqual(validateTariffCandidate({ ...input(), catalogueReferenceDay: "2026-06-16" }), { ok: false, reason: "stale_catalogue" });
  assert.deepEqual(validateTariffCandidate({ ...input(), products: [product, product] }), { ok: false, reason: "ambiguous_product" });
  assert.deepEqual(validateTariffCandidate({ ...input(), reviewedExternalId: "unknown" }), { ok: false, reason: "unreviewed_product" });
});

test("candidate gate fails closed on incomplete data and invalid applicability", () => {
  for (const bad of [{ ...product, currency: "USD" }, { ...product, transport: "international" }, { ...product, priceThrough: "" }, { ...product, productFrom: "2026-02-30" }, { ...product, heightMm: { min: 5, max: 1 } }]) assert.deepEqual(validateTariffCandidate({ ...input(), products: [bad] }), { ok: false, reason: "incomplete_product" });
  for (const bad of [{ ...product, priceThrough: "2026-06-14" }, { ...product, weightG: { min: 1, max: 19 } }, { ...product, lengthMm: { min: 140, max: 234 } }]) assert.deepEqual(validateTariffCandidate({ ...input(), products: [bad] }), { ok: false, reason: "not_applicable" });
  assert.deepEqual(validateTariffCandidate({ ...input(), shipment: { ...input().shipment, heightMm: 0 } }), { ok: false, reason: "invalid_input" });
});

test("civil reference dates use Berlin day across midnight and require fresh retrieval", () => {
  const midnight = { ...input(), catalogueReferenceDay: "2026-06-16", retrievedAt: new Date("2026-06-15T22:01:00Z"), now: new Date("2026-06-15T22:05:00Z") };
  assert.equal(validateTariffCandidate(midnight).ok, true);
  assert.deepEqual(validateTariffCandidate({ ...midnight, retrievedAt: new Date("2026-06-15T21:59:00Z") }), { ok: false, reason: "stale_catalogue" });
  assert.deepEqual(validateTariffCandidate({ ...input(), products: [{ ...product, grossPrice: Number.NaN }] }), { ok: false, reason: "invalid_price" });
});
