import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { emailLeads, users } from "@/db/schema";
import { apiError } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/guest-checkout";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { verifyMarketingEmailToken } from "@/lib/marketing-email-tokens";
import { marketingUnsubscribeSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "no-store" };

/** Category-scoped unsubscribe; the token is applied only after a user confirms on the page. */
export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  const body = await readBoundedJson(req, 2048);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = marketingUnsubscribeSchema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);

  const topic = parsed.data.topic;
  const scope = { action: "unsubscribe" as const, topic, version: 0 };
  const account = verifyMarketingEmailToken(parsed.data.token, { audience: "user", ...scope });
  const lead = verifyMarketingEmailToken(parsed.data.token, { audience: "lead", ...scope });
  if (!account && !lead) return apiError("invalid_unsubscribe_link", 400);

  if (account) {
    await db.transaction(async (tx) => {
      // Lock the row so two category-specific unsubscribes cannot overwrite
      // each other's flags, and invalidate any preference form opened earlier.
      const [current] = await tx.select({
        tipsEmailsEnabled: users.tipsEmailsEnabled,
        campaignEmailsEnabled: users.campaignEmailsEnabled,
        marketingPreferencesRevision: users.marketingPreferencesRevision,
      }).from(users).where(eq(users.id, account.id)).for("update");
      if (!current) return;
      const tipsEmailsEnabled = topic === "tips" ? false : current.tipsEmailsEnabled;
      const campaignEmailsEnabled = topic === "campaign" ? false : current.campaignEmailsEnabled;
      await tx.update(users).set({
        tipsEmailsEnabled,
        campaignEmailsEnabled,
        marketingPreferencesRevision: current.marketingPreferencesRevision + 1,
        ...(!tipsEmailsEnabled && !campaignEmailsEnabled ? { marketingWithdrawnAt: new Date() } : {}),
      }).where(eq(users.id, account.id));
    });
  } else if (lead) {
    await db.transaction(async (tx) => {
      // Double-clicks are harmless, while parallel unsubscriptions of different
      // topics must preserve both changes rather than applying stale snapshots.
      const [current] = await tx.select({
        tipsEmailsEnabled: emailLeads.tipsEmailsEnabled,
        campaignEmailsEnabled: emailLeads.campaignEmailsEnabled,
      }).from(emailLeads).where(eq(emailLeads.id, lead.id)).for("update");
      if (!current) return;
      const tipsEmailsEnabled = topic === "tips" ? false : current.tipsEmailsEnabled;
      const campaignEmailsEnabled = topic === "campaign" ? false : current.campaignEmailsEnabled;
      const now = new Date();
      await tx.update(emailLeads).set({
        tipsEmailsEnabled,
        campaignEmailsEnabled,
        ...(!tipsEmailsEnabled && !campaignEmailsEnabled ? { unsubscribedAt: now } : {}),
        updatedAt: now,
      }).where(eq(emailLeads.id, lead.id));
    });
  }

  return NextResponse.json({ ok: true }, { headers: privateHeaders });
}
