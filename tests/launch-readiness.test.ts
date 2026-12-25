import assert from "node:assert/strict";
import test from "node:test";
import { COMPANY_LEGAL, UG_REGISTRATION_FIELDS, hasPendingCompanyPlaceholders } from "@/config/company";
import { ROADMAP_FEATURES, isFeatureLive } from "@/config/roadmap";
import { getNextPickupMoment } from "@/lib/postal/pickup";
import { buildDomesticTariffQuote } from "@/lib/postal/deutsche-post/tariff-quote";
import {
  decodeVehicleNote,
  encodeVehicleNote,
  formatVehicleSummary,
  isValidDutchKenteken,
  isValidFin,
  lookupRdwVehicle,
  normalizeKenteken,
} from "@/lib/rdw/client";

test("company.ts keeps exactly the declared UG registration placeholder fields", () => {
  assert.equal(COMPANY_LEGAL.supportEmail, "support@collabrains.nl");
  assert.equal(hasPendingCompanyPlaceholders(), true);
  for (const field of UG_REGISTRATION_FIELDS) {
    assert.ok(String(COMPANY_LEGAL[field]).includes("PLACEHOLDER"), `missing placeholder marker on ${field}`);
  }
  // Only verified active payment methods (Stripe card + iDEAL)
  assert.deepEqual([...COMPANY_LEGAL.activePaymentMethods], ["stripe_card", "ideal"]);
});

test("roadmap.ts separates live MVP features from Binnenkort/Gepland items", () => {
  assert.equal(isFeatureLive("pdf_upload_de"), true);
  assert.equal(isFeatureLive("rdw_vehicle"), true);
  assert.equal(isFeatureLive("intl_shipping"), false);
  assert.equal(isFeatureLive("ai_letter"), false);
  assert.equal(ROADMAP_FEATURES.intl_shipping.status, "binnenkort");
  assert.equal(ROADMAP_FEATURES.klarna.status, "gepland");
});

test("getNextPickupMoment rolls past cutoff hour and weekends in Europe/Berlin", () => {
  // Friday 2026-12-25 08:00 UTC (09:00 CET) -> before 10:00 cutoff -> today
  const fridayMorning = getNextPickupMoment(new Date("2026-12-25T08:00:00Z"));
  assert.equal(fridayMorning.isToday, true);
  assert.equal(fridayMorning.dateIso, "2026-12-25");

  // Friday 2026-12-25 10:30 UTC (11:30 CET) -> after cutoff -> Monday 2026-12-28
  const fridayNoon = getNextPickupMoment(new Date("2026-12-25T10:30:00Z"));
  assert.equal(fridayNoon.isToday, false);
  assert.equal(fridayNoon.dateIso, "2026-12-28");
  assert.ok(fridayNoon.label.de.includes("10:00 Uhr"));
});

test("buildDomesticTariffQuote uses configured catalog with zero invented PostNL prices", () => {
  const quote = buildDomesticTariffQuote({ method: "standard", pages: 1, now: new Date("2026-12-25T08:00:00Z") });
  assert.equal(quote.destination, "DE");
  assert.equal(quote.carrier, "deutsche_post");
  assert.equal(quote.effectivePriceCents, 495);
  assert.equal(quote.verifiedPostNlComparisonCents, null);
});

test("RDW client normalizes plates, validates FIN, handles API response & encodes notes cleanly", async () => {
  assert.equal(normalizeKenteken("g-123-bb"), "G123BB");
  assert.equal(isValidDutchKenteken("G-123-BB"), true);
  assert.equal(isValidDutchKenteken("12"), false);
  assert.equal(isValidFin("WVWZZZ1KZ6W000001"), true);
  assert.equal(isValidFin("SHORT"), false);

  const finResult = await lookupRdwVehicle({ fin: "WVWZZZ1KZ6W000001" });
  assert.equal(finResult.ok, false);
  if (!finResult.ok) assert.equal(finResult.code, "fin_manual_only");

  const mocked = await lookupRdwVehicle(
    { kenteken: "g-123-bb" },
    async () =>
      new Response(
        JSON.stringify([
          {
            kenteken: "G123BB",
            merk: "VOLKSWAGEN",
            handelsbenaming: "GOLF",
            voertuigsoort: "Personenauto",
            datum_eerste_toelating: "20210415",
            vervaldatum_apk: "20270415",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  );
  assert.equal(mocked.ok, true);
  if (mocked.ok) {
    assert.equal(mocked.vehicle.apkVervaldatum, "2027-04-15");
    assert.equal(mocked.vehicle.eersteToelating, "2021-04-15");
    const encoded = encodeVehicleNote(mocked.vehicle);
    const decoded = decodeVehicleNote(encoded);
    assert.deepEqual(decoded, mocked.vehicle);
    assert.ok(formatVehicleSummary(mocked.vehicle).includes("G123BB"));
  }
});
