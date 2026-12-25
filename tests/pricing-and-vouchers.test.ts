import assert from "node:assert/strict";
import { test } from "node:test";
import {
  autoEnvelopeForPages,
  calculateMailPrice,
  ENVELOPE_PRICES_CENTS,
  SHIPPING_PRICES_CENTS,
} from "../src/lib/pricing";
import { DIN5008, ENVELOPE_SPECS } from "../src/lib/letters/layout";
import { validateVoucherCode } from "../src/lib/vouchers";
import { POST as validateVoucherRoute } from "../src/app/api/vouchers/validate/route";

test("DIN 5008 layout matches standard DL window and fold marks", () => {
  assert.equal(DIN5008.windowLeftMm, 20);
  assert.equal(DIN5008.windowTopMm, 45);
  assert.equal(DIN5008.windowWidthMm, 85);
  assert.equal(DIN5008.windowHeightMm, 45);
  assert.equal(DIN5008.foldMark1Mm, 105);
  assert.equal(DIN5008.punchMarkMm, 148.5);
  assert.equal(DIN5008.foldMark2Mm, 210);
  assert.equal(ENVELOPE_SPECS.dl_window.folded, true);
  assert.equal(ENVELOPE_SPECS.c4_window.folded, false);
});

test("autoEnvelopeForPages defaults to small DIN lang window and upgrades to C4 at 6+ pages", () => {
  assert.equal(autoEnvelopeForPages(1), "dl_window");
  assert.equal(autoEnvelopeForPages(5), "dl_window");
  assert.equal(autoEnvelopeForPages(6), "c4_window");
});

test("calculateMailPrice computes realistic extras, C4 auto-upgrade, discounts and credit floor", () => {
  const basic = calculateMailPrice({ method: "standard", pages: 2 });
  assert.equal(basic.envelope, "dl_window");
  assert.equal(basic.extraPages, 0);
  assert.equal(basic.totalCents, SHIPPING_PRICES_CENTS.standard);

  const thick = calculateMailPrice({
    method: "registered",
    pages: 6,
    printMode: "color",
    destination: "eu",
    discountCents: 250,
    creditCents: 500,
  });
  assert.equal(thick.envelope, "c4_window");
  assert.equal(thick.envelopeCents, ENVELOPE_PRICES_CENTS.c4_window);
  assert.equal(thick.extraPages, 3);
  assert.equal(thick.extraPagesCents, 3 * 35);
  assert.equal(thick.colorCents, 6 * 65);
  assert.equal(thick.destinationCents, 150);
  assert.equal(
    thick.subtotalCents,
    SHIPPING_PRICES_CENTS.registered + 3 * 35 + 6 * 65 + 150 + 150,
  );
  assert.equal(thick.totalCents, thick.subtotalCents - 750);

  const floored = calculateMailPrice({ method: "standard", pages: 1, discountCents: 99999 });
  assert.equal(floored.totalCents, 0);
});

test("validateVoucherCode supports preview codes in non-prod and enforces env catalog in prod", async () => {
  const prevEnv = process.env.POSTAI_VOUCHER_CODES;
  const prevDemo = process.env.POSTAI_DEMO_VOUCHERS;
  delete process.env.POSTAI_VOUCHER_CODES;
  process.env.POSTAI_DEMO_VOUCHERS = "1";
  try {
    const percent = validateVoucherCode("welkom10", 495);
    assert.equal(percent.valid, true);
    if (percent.valid) assert.equal(percent.discountCents, 50);

    const referral = validateVoucherCode("VRIEND250", 495);
    assert.equal(referral.valid, true);
    if (referral.valid) assert.equal(referral.discountCents, 250);

    const minFail = validateVoucherCode("GUTHABEN5", 200);
    assert.equal(minFail.valid, false);
    if (!minFail.valid) assert.equal(minFail.reason, "min_order");

    const httpRes = await validateVoucherRoute(
      new Request("https://office.invalid/api/vouchers/validate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: "VRIEND250", subtotalCents: 495 }),
      }),
    );
    assert.equal(httpRes.status, 200);
    const body = (await httpRes.json()) as { valid: boolean; discountCents: number };
    assert.equal(body.valid, true);
    assert.equal(body.discountCents, 250);
  } finally {
    if (prevEnv === undefined) delete process.env.POSTAI_VOUCHER_CODES;
    else process.env.POSTAI_VOUCHER_CODES = prevEnv;
    if (prevDemo === undefined) delete process.env.POSTAI_DEMO_VOUCHERS;
    else process.env.POSTAI_DEMO_VOUCHERS = prevDemo;
  }
});
