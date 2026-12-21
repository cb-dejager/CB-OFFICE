import test from "node:test";
import assert from "node:assert/strict";
import { mapProviderCandidate } from "../src/lib/postal/deutsche-post/provider-mapping";
import { validateTariffCandidate } from "../src/lib/postal/deutsche-post/tariff-validation";

const base = {
  extProductid: "123", transport: "national", currency: "EUR", grossprice: 1.1,
  startDate: "2026-01-01T00:00:00", endDate: "2026-12-31T23:59:59",
  startdatePrice: "2026-01-01T00:00:00", enddatePrice: "2026-12-31T23:59:59",
  minWeight: 1, maxWeight: 20, minLength: 140, maxLength: 235,
  minWidth: 90, maxWidth: 125, minHeight: 0, maxHeight: 5,
};
test("maps documented aliases and passes synthetic candidate to the offline validator", () => {
  const mapped = mapProviderCandidate(base);
  assert.equal(mapped.ok, true);
  if (!mapped.ok) return;
  const result = validateTariffCandidate({ products: [mapped.candidate], reviewedExternalId: "123", catalogueReferenceDay: "2026-06-15", retrievedAt: new Date("2026-06-15T09:59:00Z"), now: new Date("2026-06-15T10:00:00Z"), shipment: { weightG: 20, lengthMm: 235, widthMm: 125, heightMm: 5 } });
  assert.equal(result.ok, true);
  const spec = { ext_id: "123", transport: "national", currency: "EUR", grossprice: 1.1, startdate: "2026-01-01", enddate: "2026-12-31", startdate_price: "2026-01-01", enddate_price: "2026-12-31", minweight: 1, maxweight: 20, minlength: 140, maxlength: 235, minwidth: 90, maxwidth: 125, minheight: 0, maxheight: 5 };
  assert.deepEqual(mapProviderCandidate(spec), mapped);
});

test("rejects missing, conflicting, malformed or ambiguous fields rather than guessing", () => {
  const missing = mapProviderCandidate({ ...base, enddatePrice: undefined });
  assert.deepEqual(missing, { ok: false, invalidFields: ["priceThrough"] });
  const conflict = mapProviderCandidate({ ...base, ext_id: "different", minweight: 2, endDate: "2026-12-31T12:00:00", grossprice: "1.10" });
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.deepEqual(conflict.invalidFields, ["externalId", "grossPrice", "productThrough", "weightG"]);
  const bad = mapProviderCandidate({ ...base, endDate: "2026-12-31T23:59:59Z", maxLength: -1 });
  assert.deepEqual(bad, { ok: false, invalidFields: ["productThrough", "lengthMm"] });
});
