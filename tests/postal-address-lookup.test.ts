import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isSafeAddressSuggestion,
  lookupDutchAddress,
  lookupGermanAddress,
} from "../src/lib/postal/address-lookup";

function jsonResponse(value: unknown, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json", ...headers } });
}

test("Dutch lookup sends only postcode and house number and deduplicates safe PDOK results", async () => {
  const requests: Array<{ url: URL; options?: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    requests.push({ url: new URL(String(input)), options: init });
    return jsonResponse({ response: { docs: [
      { postcode: "1234 AB", straatnaam: "Keizersgracht", huisnummer: 15, huisletter: "B", woonplaatsnaam: "Amsterdam" },
      { postcode: "1234AB", straatnaam: "Keizersgracht", huisnummer: "15", huisletter: "B", woonplaatsnaam: "Amsterdam" },
      { postcode: "9999 ZZ", straatnaam: "Andere straat", huisnummer: 15, woonplaatsnaam: "Dorp" },
      { postcode: "1234 AB", straatnaam: "Keizersgracht", huisnummer: 15, huisletter: "A", woonplaatsnaam: "Amsterdam" },
      { postcode: "1234 AB", straatnaam: "", huisnummer: 15, huisletter: "B", woonplaatsnaam: "Amsterdam" },
    ] } });
  };

  const results = await lookupDutchAddress("1234ab", "15B", fetcher);
  assert.deepEqual(results, [{ postalCode: "1234 AB", street: "Keizersgracht", city: "Amsterdam" }]);
  const requestCall = requests[0];
  assert.ok(requestCall);
  assert.equal(requestCall.url.origin, "https://api.pdok.nl");
  assert.match(requestCall.url.searchParams.get("q") ?? "", /postcode:1234AB AND huisnummer:15/);
  assert.equal(requestCall.url.searchParams.get("rows"), "8");
  assert.equal(requestCall.options?.cache, "no-store");
  assert.equal(requestCall.options?.redirect, "error");
  assert.equal(isSafeAddressSuggestion(results[0]), true);
  assert.equal(isSafeAddressSuggestion({ ...results[0], city: "x".repeat(161) }), false);
});

test("Dutch lookup refuses a suffixed house number when the provider cannot confirm its suffix", async () => {
  const fetcher: typeof fetch = async () => jsonResponse({ response: { docs: [
    { postcode: "1234 AB", straatnaam: "Voorbeeldstraat", huisnummer: 15, woonplaatsnaam: "Utrecht" },
  ] } });
  assert.deepEqual(await lookupDutchAddress("1234 AB", "15A", fetcher), []);
});

test("German lookup removes a trailing house number before querying OpenPLZ", async () => {
  const requests: Array<{ url: URL; options?: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    requests.push({ url: new URL(String(input)), options: init });
    return jsonResponse([
      { name: "Hauptstraße", postalcode: "52064", locality: "Aachen" },
      { name: "Hauptstraße", postalcode: "52064", locality: "Aachen" },
      { name: "Hauptstraße", postalcode: "52065", locality: "Aachen" },
      { name: "", postalcode: "52064", locality: "Aachen" },
    ]);
  };

  const results = await lookupGermanAddress("52064", "Hauptstraße 17", fetcher);
  assert.deepEqual(results, [{ postalCode: "52064", street: "Hauptstraße", city: "Aachen" }]);
  const requestCall = requests[0];
  assert.ok(requestCall);
  assert.equal(requestCall.url.origin, "https://openplzapi.org");
  assert.equal(requestCall.url.pathname, "/de/Streets");
  assert.equal(requestCall.url.searchParams.get("postalCode"), "52064");
  assert.equal(requestCall.url.searchParams.get("name"), "Hauptstraße");
  assert.equal(requestCall.url.searchParams.has("houseNumber"), false);
  assert.equal(requestCall.options?.cache, "no-store");
  assert.equal(requestCall.options?.redirect, "error");
});

test("invalid inputs do not call external address providers", async () => {
  let requests = 0;
  const fetcher: typeof fetch = async () => {
    requests++;
    return jsonResponse([]);
  };
  assert.deepEqual(await lookupDutchAddress("12345", "15", fetcher), []);
  assert.deepEqual(await lookupDutchAddress("1234 AB", "", fetcher), []);
  assert.deepEqual(await lookupGermanAddress("5206", "Hauptstraße", fetcher), []);
  assert.deepEqual(await lookupGermanAddress("52064", "AB", fetcher), []);
  assert.equal(requests, 0);
});

test("provider error, oversized response and malformed JSON fail closed", async () => {
  const unavailable: typeof fetch = async () => new Response("", { status: 502 });
  await assert.rejects(() => lookupGermanAddress("52064", "Hauptstraße", unavailable), /provider_unavailable/);

  const oversized: typeof fetch = async () => new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(256 * 1024 + 1));
      controller.close();
    },
  }));
  await assert.rejects(() => lookupGermanAddress("52064", "Hauptstraße", oversized), /response_too_large/);

  const malformed: typeof fetch = async () => new Response("not-json", { status: 200 });
  await assert.rejects(() => lookupGermanAddress("52064", "Hauptstraße", malformed), SyntaxError);
});
