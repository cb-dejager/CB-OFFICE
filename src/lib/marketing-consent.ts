import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { communicationEmailOutbox, emailLeads } from "@/db/schema";
import type { Locale } from "@/i18n/messages";

const CONSENT_VERSION = "marketing-2026-12-16";

export type MarketingLeadConsentInput = {
  email: string;
  locale: Locale;
  source: "landing" | "free_tool";
  tipsEmailsEnabled: boolean;
  campaignEmailsEnabled: boolean;
};

/** Persist one consent revision and its confirmation email as an atomic transaction. */
export async function saveMarketingLeadConsent(input: MarketingLeadConsentInput): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(emailLeads)
      .where(eq(emailLeads.email, input.email)).for("update");
    if (existing?.confirmedAt && !existing.unsubscribedAt &&
        existing.tipsEmailsEnabled === input.tipsEmailsEnabled &&
        existing.campaignEmailsEnabled === input.campaignEmailsEnabled) return;

    let leadId: string;
    let revision: number;
    const updateConsent = async (id: string, nextRevision: number) => {
      await tx.update(emailLeads).set({
        locale: input.locale,
        source: input.source,
        tipsEmailsEnabled: input.tipsEmailsEnabled,
        campaignEmailsEnabled: input.campaignEmailsEnabled,
        consentVersion: CONSENT_VERSION,
        confirmationRevision: nextRevision,
        consentedAt: now,
        confirmedAt: null,
        unsubscribedAt: null,
        updatedAt: now,
      }).where(eq(emailLeads.id, id));
    };

    if (existing) {
      leadId = existing.id;
      revision = existing.confirmationRevision + 1;
      await updateConsent(leadId, revision);
    } else {
      // FOR UPDATE cannot lock a missing email row. Let the unique index serialize
      // first-time inserts, then lock and update the winning row on a conflict.
      const [inserted] = await tx.insert(emailLeads).values({
        id: randomUUID(),
        email: input.email,
        locale: input.locale,
        source: input.source,
        tipsEmailsEnabled: input.tipsEmailsEnabled,
        campaignEmailsEnabled: input.campaignEmailsEnabled,
        consentVersion: CONSENT_VERSION,
        confirmationRevision: 1,
        consentedAt: now,
        createdAt: now,
        updatedAt: now,
      }).onConflictDoNothing({ target: emailLeads.email }).returning({
        id: emailLeads.id,
        confirmationRevision: emailLeads.confirmationRevision,
      });
      if (inserted) {
        leadId = inserted.id;
        revision = inserted.confirmationRevision;
      } else {
        const [raced] = await tx.select().from(emailLeads)
          .where(eq(emailLeads.email, input.email)).for("update");
        if (!raced) throw new Error("Email lead disappeared after a unique conflict");
        if (raced.confirmedAt && !raced.unsubscribedAt &&
            raced.tipsEmailsEnabled === input.tipsEmailsEnabled &&
            raced.campaignEmailsEnabled === input.campaignEmailsEnabled) return;
        leadId = raced.id;
        revision = raced.confirmationRevision + 1;
        await updateConsent(leadId, revision);
      }
    }

    await tx.insert(communicationEmailOutbox).values({
      eventKey: `marketing-confirm:${leadId}:${revision}`,
      kind: "marketing_confirmation",
      leadId,
      locale: input.locale,
      payload: { confirmationRevision: revision },
    }).onConflictDoNothing({ target: communicationEmailOutbox.eventKey });
  });
}
