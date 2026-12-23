import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../src/app/api/postal/address-lookup/route";

function request(url: string) {
  return new Request(url, { headers: { "x-real-ip": `postal-test-${randomUUID()}` } });
}

test("postal lookup route validates inputs and returns private, no-store Dutch suggestions", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: URL[] = [];
  globalThis.fetch = async (input) => {
    requestedUrls.push(new URL(String(input)));
    return Response.json({ response: { docs: [
      { postcode: "1234 AB", straatnaam: "Keizersgracht", huisnummer: 15, woonplaatsnaam: "Amsterdam" },
    ] } });
  };
  try {
    const invalid = await GET(request("https://postai.test/api/postal/address-lookup?country=NL&postalCode=1234%20AB"));
    assert.equal(invalid.status, 400);
    assert.equal(invalid.headers.get("cache-control"), "private, no-store");

    const response = await GET(request("https://postai.test/api/postal/address-lookup?country=NL&postalCode=1234%20AB&houseNumber=15"));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), {
      results: [{ postalCode: "1234 AB", street: "Keizersgracht", city: "Amsterdam" }],
    });
    const requestedUrl = requestedUrls[0];
    assert.ok(requestedUrl);
    const upstreamQuery = requestedUrl.searchParams.get("q") ?? "";
    assert.match(upstreamQuery, /postcode:1234AB AND huisnummer:15/);
    assert.doesNotMatch(upstreamQuery, /@|Anna|Meyer|street|email|phone/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("postal lookup route reports provider failure without caching or exposing provider details", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("provider secret or URL must not leak"); };
  try {
    const response = await GET(request("https://postai.test/api/postal/address-lookup?country=DE&postalCode=52064&street=Hauptstra%C3%9Fe"));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), { error: "address_lookup_unavailable", results: [] });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
