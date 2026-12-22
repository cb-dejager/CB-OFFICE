import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { communicationEmailOutbox, users } from "@/db/schema";
import { apiError, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { isSameOriginMutation } from "@/lib/guest-checkout";
import { getServerLocale } from "@/i18n/server";
import { emailPreferencesSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "private, no-store" };

/** Read the signed-in account's shipment and optional marketing preferences. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);

  const [row] = await db.select({
    shipmentStatusEmailsEnabled: users.shipmentStatusEmailsEnabled,
    tipsEmailsEnabled: users.tipsEmailsEnabled,
    campaignEmailsEnabled: users.campaignEmailsEnabled,
    marketingPreferencesRevision: users.marketingPreferencesRevision,
  }).from(users).where(eq(users.id, user.id)).limit(1);
  if (!row) return apiError("not_found", 404);
  return NextResponse.json(row, { headers: privateHeaders });
}

/** Save only the signed-in user's email preferences and record marketing consent changes. */
export async function PATCH(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  if (user.email.toLowerCase() === "demo@postai.app") return apiError("demo_account_disabled", 403);

  const parsed = await parseBody(req, emailPreferencesSchema);
  if (!parsed.ok) return parsed.response;
  const preferredLocale = await getServerLocale();
  const result = await db.transaction(async (tx) => {
    // Serialize preference writes with unsubscribe requests and compare the
    // revision returned by GET. A stale tab must not restore an opted-out topic.
    const [current] = await tx.select({
      tipsEmailsEnabled: users.tipsEmailsEnabled,
      campaignEmailsEnabled: users.campaignEmailsEnabled,
      marketingConsentAt: users.marketingConsentAt,
      marketingWithdrawnAt: users.marketingWithdrawnAt,
      marketingPreferencesRevision: users.marketingPreferencesRevision,
    }).from(users).where(eq(users.id, user.id)).for("update");
    if (!current) return { kind: "not_found" } as const;
    if (current.marketingPreferencesRevision !== parsed.data.marketingPreferencesRevision) {
      return { kind: "stale" } as const;
    }

    const now = new Date();
    const nextMarketing = parsed.data.tipsEmailsEnabled || parsed.data.campaignEmailsEnabled;
    const currentMarketing = current.tipsEmailsEnabled || current.campaignEmailsEnabled;
    const marketingChanged = parsed.data.tipsEmailsEnabled !== current.tipsEmailsEnabled ||
      parsed.data.campaignEmailsEnabled !== current.campaignEmailsEnabled;
    const hasActiveConsent = Boolean(current.marketingConsentAt && !current.marketingWithdrawnAt);
    const consentChanged = nextMarketing
      ? marketingChanged || !hasActiveConsent
      : currentMarketing;
    const consentUpdate = nextMarketing && consentChanged
      ? { marketingConsentAt: now, marketingWithdrawnAt: null }
      : !nextMarketing && currentMarketing
        ? { marketingWithdrawnAt: now }
        : {};
    const nextRevision = current.marketingPreferencesRevision + Number(marketingChanged || consentChanged);

    const [updated] = await tx.update(users).set({
      preferredLocale,
      shipmentStatusEmailsEnabled: parsed.data.shipmentStatusEmailsEnabled,
      tipsEmailsEnabled: parsed.data.tipsEmailsEnabled,
      campaignEmailsEnabled: parsed.data.campaignEmailsEnabled,
      marketingPreferencesRevision: nextRevision,
      ...consentUpdate,
    }).where(eq(users.id, user.id)).returning({
      shipmentStatusEmailsEnabled: users.shipmentStatusEmailsEnabled,
      tipsEmailsEnabled: users.tipsEmailsEnabled,
      campaignEmailsEnabled: users.campaignEmailsEnabled,
      marketingPreferencesRevision: users.marketingPreferencesRevision,
    });
    if (!updated) return { kind: "not_found" } as const;
    if (parsed.data.tipsEmailsEnabled && !current.tipsEmailsEnabled) {
      await tx.insert(communicationEmailOutbox).values({
        eventKey: `tips-user:${user.id}:${nextRevision}`,
        kind: "tips",
        userId: user.id,
        locale: preferredLocale,
      }).onConflictDoNothing({ target: communicationEmailOutbox.eventKey });
    }
    return { kind: "updated", row: updated } as const;
  });
  if (result.kind === "not_found") return apiError("not_found", 404);
  if (result.kind === "stale") return apiError("preferences_changed", 409);
  return NextResponse.json(result.row, { headers: privateHeaders });
}
