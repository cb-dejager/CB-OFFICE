import test from "node:test";
import assert from "node:assert/strict";
import { createAddressSheet, AddressSheetError } from "../src/lib/postal/address-sheet";
import { extractPdfText } from "../src/lib/postal/pdf-text";

const addresses = { senderAddress: "Anna Müller\nStraße 2\n10115 Berlin", recipientAddress: "Köln GmbH\nWeg 5\n50667 Köln" };
const errorCode = (code: string) => (error: unknown) => error instanceof AddressSheetError && error.code === code;

test("address sheet keeps the actual German address text on a single A4 page", async () => {
  const pdf = createAddressSheet(addresses);
  const result = await extractPdfText(pdf);
  assert.equal(result.pages, 1);
  assert.deepEqual(result.inspection.nonA4PortraitPages, []);
  for (const text of ["Anna Müller", "Straße 2", "10115 Berlin", "Köln GmbH", "Weg 5", "50667 Köln"]) assert.ok(result.text.includes(text), text);
  assert.doesNotMatch(result.text, /Mein eigener Brieftext/);
});

test("address sheet rejects missing, unsupported, excessive or overflowing data", () => {
  assert.throws(() => createAddressSheet({ ...addresses, senderAddress: " " }), errorCode("empty"));
  assert.throws(() => createAddressSheet({ ...addresses, recipientAddress: "Name\n\nOrt" }), errorCode("empty"));
  assert.throws(() => createAddressSheet({ ...addresses, senderAddress: "A\nB\nC\nD\nE\nF\nG" }), errorCode("too_many_lines"));
  assert.throws(() => createAddressSheet({ ...addresses, recipientAddress: "名字" }), errorCode("unsupported_characters"));
  assert.throws(() => createAddressSheet({ ...addresses, recipientAddress: "Name\u202efoo" }), errorCode("unsupported_characters"));
  assert.throws(() => createAddressSheet({ ...addresses, senderAddress: "W".repeat(100) }), errorCode("line_too_long"));
  assert.throws(() => createAddressSheet({ ...addresses, recipientAddress: "W".repeat(100) }), errorCode("line_too_long"));
});
