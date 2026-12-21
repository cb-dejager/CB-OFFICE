import test from "node:test";
import assert from "node:assert/strict";
import { labelledAddressHints } from "../src/lib/postal/address-hints";

test("returns explicit German address blocks only as suggestions", () => {
  const result = labelledAddressHints("Absender: Anna Meyer\nHauptstrasse 1\n10115 Berlin\n\nEmpfänger:\nFirma Beispiel\nBeispielweg 2\n50667 Köln\n\nBrieftext");
  assert.equal(result.sender, "Anna Meyer\nHauptstrasse 1\n10115 Berlin");
  assert.equal(result.recipient, "Firma Beispiel\nBeispielweg 2\n50667 Köln");
});

test("leaves unlabelled, incomplete and ambiguous addresses unassigned", () => {
  assert.deepEqual(labelledAddressHints("Anna Meyer\nHauptstrasse 1\n10115 Berlin"), { sender: null, recipient: null });
  assert.equal(labelledAddressHints("Absender: A\nB\n10115 Berlin\n\nAbsender: C\nD\n50667 Köln").sender, null);
  assert.equal(labelledAddressHints("Empfänger: A\nB").recipient, null);
});
