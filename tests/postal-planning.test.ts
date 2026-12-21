import test from "node:test";
import assert from "node:assert/strict";
import { dispatchDateWindow, validDispatchDate } from "../src/lib/postal/schedule";
import { minimumGrossQuoteCents } from "../src/lib/postal/quote";

test("dispatch window uses German calendar dates and includes day 14", () => {
  const now = new Date("2026-03-28T23:30:00Z");
  assert.deepEqual(dispatchDateWindow(now), { min: "2026-03-29", max: "2026-04-12" });
  assert.equal(validDispatchDate("2026-03-28", now), false);
  assert.equal(validDispatchDate("2026-03-29", now), true);
  assert.equal(validDispatchDate("2026-04-12", now), true);
  assert.equal(validDispatchDate("2026-04-13", now), false);
  assert.equal(validDispatchDate("2026-02-30", now), false);
  assert.equal(validDispatchDate("2026-4-1", now), false);
});

test("German date boundary and autumn clock change remain civil dates", () => {
  assert.equal(dispatchDateWindow(new Date("2026-12-31T23:30:00Z")).min, "2027-01-01");
  assert.equal(dispatchDateWindow(new Date("2026-10-24T22:30:00Z")).min, "2026-10-25");
  assert.equal(validDispatchDate("2026-10-25", new Date(NaN)), false);
});

test("quote rounds up and covers supplied costs, fees, tax and target margin", () => {
  const input = { postageCents: 95, productionCents: 65, operationsCents: 40, paymentFixedCents: 25, paymentRateBps: 150, vatBps: 1900, targetMarginBps: 3000 };
  const price = minimumGrossQuoteCents(input);
  const passes = (p: number) => p * 10_000 * (10_000 - input.targetMarginBps) >= (input.postageCents + input.productionCents + input.operationsCents + input.paymentFixedCents) * 10_000 * (10_000 + input.vatBps) + p * input.paymentRateBps * (10_000 + input.vatBps);
  assert.ok(passes(price));
  assert.equal(passes(price - 1), false);
});

test("quote rejects bad and mathematically impossible inputs", () => {
  const base = { postageCents: 95, productionCents: 65, operationsCents: 40, paymentFixedCents: 25, paymentRateBps: 150, vatBps: 1900, targetMarginBps: 3000 };
  assert.throws(() => minimumGrossQuoteCents({ ...base, postageCents: -1 }));
  assert.throws(() => minimumGrossQuoteCents({ ...base, productionCents: 0.5 }));
  assert.throws(() => minimumGrossQuoteCents({ ...base, paymentRateBps: 9900, targetMarginBps: 9900 }));
});
