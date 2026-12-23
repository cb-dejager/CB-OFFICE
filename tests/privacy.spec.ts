import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });
const baseURL = "http://localhost:3000";
// CI saw "read ECONNRESET" on a POST: do not reuse a socket the dev server may be closing.
test.use({ baseURL, extraHTTPHeaders: { connection: "close" } });

test("privacy export returns everything stored for the account", async ({ request }) => {
  const login = await request.post("/api/auth/login", {
    data: { email: "demo@postai.app", password: "demo1234" },
  });
  expect(login.status()).toBe(200);

  const res = await request.get("/api/privacy/export");
  expect(res.status()).toBe(200);
  const data = await res.json();
  expect(Object.keys(data)).toEqual(
    expect.arrayContaining(["account", "letters", "contacts", "clientProfiles", "orders", "deadlines", "uploadedLetterDrafts", "uploadedLetterSnapshots", "uploadedLetterPreviews", "postalPostageJobs"]),
  );
  expect(data.account.email).toBe("demo@postai.app");
  expect(data.account.preferredLocale).toMatch(/^(nl|de)$/);
  expect(Array.isArray(data.letters)).toBe(true);
  expect(Array.isArray(data.marketingEmailLeads)).toBe(true);
  expect(res.headers()["content-disposition"]).toContain("attachment");
});

test("privacy export and delete require a session", async ({ request }) => {
  expect((await request.get("/api/privacy/export")).status()).toBe(401);
  expect((await request.post("/api/privacy/delete", { data: { confirm: "VERWIJDEREN" } })).status()).toBe(401);
});

test("deleting the shared demo account is refused, wrong keyword is refused too", async ({ request }) => {
  await request.post("/api/auth/login", { data: { email: "demo@postai.app", password: "demo1234" } });
  expect((await request.post("/api/privacy/delete", { data: { confirm: "ja" } })).status()).toBe(422);
  const demo = await request.post("/api/privacy/delete", { data: { confirm: "VERWIJDEREN" } });
  expect(demo.status()).toBe(409);
  expect((await demo.json()).error).toBe("demo_account_protected");
  // The account still exists afterwards.
  expect((await request.get("/api/auth/me")).status()).toBe(200);
});

test("a regular account can erase itself and is signed out", async ({ request }) => {
  const url = new URL(process.env.DATABASE_URL || "postgresql://absent");
  test.skip(
    !["localhost", "127.0.0.1"].includes(url.hostname),
    "Requires the local test database",
  );
  const email = `postai-privacy-${randomUUID()}@example.invalid`;
  const registered = await request.post("/api/auth/register", {
    data: { name: "Privacy Test", email, password: randomUUID() },
  });
  expect(registered.status()).toBe(201);
  expect((await request.get("/api/auth/me")).status()).toBe(200);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const insertedLead = await client.query<{ id: string }>(
      `INSERT INTO email_leads (email, locale, source, tips_emails_enabled, consent_version)
       VALUES ($1, 'nl', 'landing', TRUE, 'test-consent-v1') RETURNING id`,
      [email],
    );
    const leadId = insertedLead.rows[0]?.id;
    expect(leadId).toBeTruthy();
    await client.query(
      `INSERT INTO communication_email_outbox (event_key, kind, lead_id, locale)
       VALUES ($1, 'tips', $2, 'nl')`,
      [`privacy-test:${randomUUID()}`, leadId],
    );

    const exported = await request.get("/api/privacy/export");
    expect(exported.status()).toBe(200);
    const data = await exported.json();
    expect(data.account.preferredLocale).toBe("nl");
    expect(data.marketingEmailLeads).toHaveLength(1);
    expect(data.marketingEmailLeads[0].consentVersion).toBe("test-consent-v1");

    const removed = await request.post("/api/privacy/delete", { data: { confirm: "VERWIJDEREN" } });
    expect(removed.status()).toBe(200);
    expect((await request.get("/api/auth/me")).status()).toBe(401);

    expect((await client.query("SELECT id FROM email_leads WHERE id = $1", [leadId])).rowCount).toBe(0);
    expect((await client.query("SELECT id FROM communication_email_outbox WHERE lead_id = $1", [leadId])).rowCount).toBe(0);
  } finally {
    await client.end();
  }

  // Logging in again must fail: the account no longer exists.
  const relogin = await request.post("/api/auth/login", { data: { email, password: randomUUID() } });
  expect(relogin.status()).toBe(401);
});
