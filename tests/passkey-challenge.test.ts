import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeSignedChallenge,
  encodeSignedChallenge,
  passkeyOrigin,
  passkeyRpId,
} from "../src/lib/auth/passkey";

test("signed passkey challenge round-trips for login and register", () => {
  const now = 1_700_000_000_000;
  const loginToken = encodeSignedChallenge({ mode: "login", challenge: "abc123", email: "" }, now);
  const decodedLogin = decodeSignedChallenge(loginToken, "login", now + 1000);
  assert.ok(decodedLogin);
  assert.equal(decodedLogin.mode, "login");
  assert.equal(decodedLogin.challenge, "abc123");
  assert.equal(decodedLogin.email, "");

  const regToken = encodeSignedChallenge(
    { mode: "register", challenge: "xyz789", email: "sanne@example.invalid", name: "Sanne" },
    now,
  );
  const decodedReg = decodeSignedChallenge(regToken, "register", now + 1000);
  assert.ok(decodedReg);
  assert.equal(decodedReg.email, "sanne@example.invalid");
  assert.equal(decodedReg.name, "Sanne");
});

test("signed passkey challenge rejects tampering, wrong mode, and expiry", () => {
  const now = 1_700_000_000_000;
  const token = encodeSignedChallenge(
    { mode: "login", challenge: "abc123", email: "victim@example.invalid" },
    now,
  );

  // Wrong mode
  assert.equal(decodeSignedChallenge(token, "register", now + 1000), null);

  // Expired
  assert.equal(decodeSignedChallenge(token, "login", now + 11 * 60 * 1000), null);

  // Forged payload without matching signature
  const forgedBody = Buffer.from(
    JSON.stringify({ mode: "login", challenge: "forged", email: "admin@example.invalid", exp: now + 60_000 }),
    "utf8",
  ).toString("base64url");
  const [, sig] = token.split(".");
  assert.equal(decodeSignedChallenge(`${forgedBody}.${sig}`, "login", now + 1000), null);

  // Unsigned raw JSON (old vulnerable format)
  const rawJson = JSON.stringify({ mode: "login", challenge: "abc", email: "a@b.invalid" });
  assert.equal(decodeSignedChallenge(rawJson, "login", now + 1000), null);
});

test("passkeyOrigin and passkeyRpId honor forwarded proxy headers", () => {
  const req = new Request("http://0.0.0.0:3000/api/auth/passkey/login/options", {
    headers: {
      "x-forwarded-proto": "https",
      "x-forwarded-host": "office.collabrains.nl",
    },
  });
  assert.equal(passkeyOrigin(req), "https://office.collabrains.nl");
  assert.equal(passkeyRpId(req), "office.collabrains.nl");
});
