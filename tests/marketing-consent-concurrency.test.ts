import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { validateLocalTestDatabaseUrl } from "./global-setup";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
let safeTestDatabase = false;
if (testDatabaseUrl) {
  try {
    validateLocalTestDatabaseUrl(testDatabaseUrl);
    safeTestDatabase = true;
  } catch {
    // Never allow an integration test to write to a non-local or non-test database.
  }
}

describe("serialized marketing lead consent", () => {
  it("keeps concurrent first-time subscriptions on one row with monotonic confirmation revisions", {
    skip: !safeTestDatabase && "Set TEST_DATABASE_URL to a dedicated local *_test database",
  }, async () => {
    const previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = testDatabaseUrl!;
    let pool: { end(): Promise<void> } | undefined;
    let cleanup: (() => Promise<void>) | undefined;
    try {
      const [{ db, pool: databasePool }, { emailLeads, communicationEmailOutbox }, { saveMarketingLeadConsent }, { eq }] = await Promise.all([
        import("../src/db"),
        import("../src/db/schema"),
        import("../src/lib/marketing-consent"),
        import("drizzle-orm"),
      ]);
      pool = databasePool;
      const email = `consent-race-${randomUUID()}@example.invalid`;
      cleanup = async () => {
        const [lead] = await db.select({ id: emailLeads.id }).from(emailLeads).where(eq(emailLeads.email, email));
        if (lead) await db.delete(emailLeads).where(eq(emailLeads.id, lead.id));
      };

      await Promise.all([
        saveMarketingLeadConsent({
          email,
          locale: "nl",
          source: "landing",
          tipsEmailsEnabled: true,
          campaignEmailsEnabled: false,
        }),
        saveMarketingLeadConsent({
          email,
          locale: "de",
          source: "free_tool",
          tipsEmailsEnabled: false,
          campaignEmailsEnabled: true,
        }),
      ]);

      const leads = await db.select().from(emailLeads).where(eq(emailLeads.email, email));
      assert.equal(leads.length, 1, "the unique email must have exactly one lead row");
      const lead = leads[0]!;
      assert.equal(lead.confirmationRevision, 2);
      assert.equal(lead.confirmedAt, null);
      assert.equal(lead.unsubscribedAt, null);
      assert.equal(lead.consentVersion, "marketing-2026-12-16");
      assert.ok(
        (lead.locale === "nl" && lead.source === "landing" && lead.tipsEmailsEnabled && !lead.campaignEmailsEnabled) ||
        (lead.locale === "de" && lead.source === "free_tool" && !lead.tipsEmailsEnabled && lead.campaignEmailsEnabled),
        "the final row must contain one complete request, not a torn mix of consent fields",
      );

      const outbox = await db.select({ eventKey: communicationEmailOutbox.eventKey, payload: communicationEmailOutbox.payload })
        .from(communicationEmailOutbox)
        .where(eq(communicationEmailOutbox.leadId, lead.id));
      assert.equal(outbox.length, 2, "each committed revision has one idempotent confirmation event");
      assert.deepEqual(
        outbox.map((event) => event.payload.confirmationRevision ?? 0).sort((a, b) => a - b),
        [1, 2],
      );
    } finally {
      try {
        await cleanup?.();
      } finally {
        await pool?.end();
        if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = previousDatabaseUrl;
      }
    }
  });
});
