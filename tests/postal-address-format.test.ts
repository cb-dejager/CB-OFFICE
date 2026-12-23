import { test } from "node:test";
import assert from "node:assert/strict";
import {
  joinStreetAndHouseNumber,
  normalizePostalCode,
  postalCodeIsPlausible,
  splitStreetAndHouseNumber,
} from "../src/lib/postal/address-format";

test("street and house-number helpers preserve the existing envelope line", () => {
  assert.deepEqual(splitStreetAndHouseNumber("  Keizersgracht   100 B "), {
    streetName: "Keizersgracht",
    houseNumber: "100 B",
  });
  assert.deepEqual(splitStreetAndHouseNumber("Hauptstraße 17-2"), {
    streetName: "Hauptstraße",
    houseNumber: "17-2",
  });
  assert.deepEqual(splitStreetAndHouseNumber("Straße des 17. Juni"), {
    streetName: "Straße des 17. Juni",
    houseNumber: "",
  });
  assert.equal(joinStreetAndHouseNumber(" Keizersgracht ", " 100 B "), "Keizersgracht 100 B");
  assert.equal(joinStreetAndHouseNumber("", "15"), "15");
});

test("postal-code plausibility and normalization follow Dutch and German formats", () => {
  assert.equal(postalCodeIsPlausible("NL", "1234ab"), true);
  assert.equal(postalCodeIsPlausible("NL", "1234 AB"), true);
  assert.equal(normalizePostalCode("NL", " 1234ab "), "1234 AB");
  assert.equal(postalCodeIsPlausible("NL", "12345"), false);
  assert.equal(postalCodeIsPlausible("DE", "52064"), true);
  assert.equal(normalizePostalCode("DE", " 52064 "), "52064");
  assert.equal(postalCodeIsPlausible("DE", "1234 AB"), false);
});
