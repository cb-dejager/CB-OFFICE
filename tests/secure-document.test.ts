import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { decryptDocumentBytes, encryptDocumentBytes } from "../src/lib/secure-document";

const env = process.env as Record<string, string | undefined>;
const previousKey = env.POSTAI_SETTINGS_ENCRYPTION_KEY;
const previousEnv = env.NODE_ENV;
afterEach(() => {
  if (previousKey === undefined) delete env.POSTAI_SETTINGS_ENCRYPTION_KEY;
  else env.POSTAI_SETTINGS_ENCRYPTION_KEY = previousKey;
  if (previousEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = previousEnv;
});

test("encrypted document bytes round-trip and do not expose PDF text", () => {
  env.NODE_ENV = "production";
  env.POSTAI_SETTINGS_ENCRYPTION_KEY = "ab".repeat(32);
  const original = Buffer.from("%PDF-1.7\nSynthetic private document marker\n%%EOF");
  const encrypted = encryptDocumentBytes(original);
  assert.match(encrypted.toString("utf8"), /^enc:v1:/);
  assert.ok(!encrypted.includes("Synthetic private document marker"));
  assert.deepEqual(decryptDocumentBytes(encrypted), original);
});

test("encrypted document bytes reject plaintext and tampering", () => {
  env.NODE_ENV = "production";
  env.POSTAI_SETTINGS_ENCRYPTION_KEY = "ab".repeat(32);
  const encrypted = encryptDocumentBytes(Buffer.from("private PDF bytes"));
  assert.throws(() => decryptDocumentBytes(Buffer.from("plain PDF bytes")), /envelope/);
  const text = encrypted.toString("utf8");
  const tampered = `${text.slice(0, -1)}${text.endsWith("A") ? "B" : "A"}`;
  assert.throws(() => decryptDocumentBytes(Buffer.from(tampered)));
});
