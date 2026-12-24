import assert from "node:assert/strict";
import { test } from "node:test";
import { isTerminalShipmentStatus, normalizeShipmentStatus, shipmentStatusLabel } from "../src/lib/shipment-status";
import { normalizeDhlStatus } from "../src/lib/postal/deutsche-post/tracking";

test("normalizeShipmentStatus accepteert alleen bekende statussen", () => {
  assert.equal(normalizeShipmentStatus("delivered"), "delivered");
  assert.equal(normalizeShipmentStatus("in_transit"), "in_transit");
  assert.equal(normalizeShipmentStatus("iets_anders"), "unknown");
  assert.equal(normalizeShipmentStatus(null), "unknown");
});

test("isTerminalShipmentStatus stopt alleen bij delivered/returned", () => {
  assert.equal(isTerminalShipmentStatus("delivered"), true);
  assert.equal(isTerminalShipmentStatus("returned"), true);
  assert.equal(isTerminalShipmentStatus("in_transit"), false);
  assert.equal(isTerminalShipmentStatus("unknown"), false);
});

test("labels bestaan in nl en de", () => {
  assert.equal(shipmentStatusLabel("delivered", "nl"), "Bezorgd");
  assert.equal(shipmentStatusLabel("delivered", "de"), "Zugestellt");
  assert.equal(shipmentStatusLabel("exception", "nl"), "Vertraging of probleem");
});

test("DHL-statuscodes worden genormaliseerd", () => {
  assert.equal(normalizeDhlStatus("delivered", "Die Sendung wurde zugestellt"), "delivered");
  assert.equal(normalizeDhlStatus("pre-transit", null), "accepted");
  assert.equal(normalizeDhlStatus("transit", "Die Sendung ist unterwegs"), "in_transit");
  assert.equal(normalizeDhlStatus("transit", "Die Sendung befindet sich in der Zustellung"), "out_for_delivery");
  assert.equal(normalizeDhlStatus("failure", "Die Sendung konnte nicht zugestellt werden"), "exception");
  assert.equal(normalizeDhlStatus("failure", "Rücksendung an den Absender"), "returned");
  assert.equal(normalizeDhlStatus("iets_onbekends", null), "unknown");
  assert.equal(normalizeDhlStatus(null, null), "unknown");
});
