import { NextResponse } from "next/server";
import { and, count, desc, eq, isNotNull, isNull, notExists, sql } from "drizzle-orm";
import { db } from "@/db";
import { communicationEmailOutbox, emailLeads, marketingCampaigns, users } from "@/db/schema";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { isSameOriginMutation } from "@/lib/guest-checkout";
import { isDeliverableEmail } from "@/lib/communication-email";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { adminMarketingCampaignSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "private, no-store" };
const MAX_CAMPAIGN_RECIPIENTS = 25_000;
const INSERT_BATCH_SIZE = 500;

type Recipient = { audience: "user" | "lead"; id: string; locale: "nl" | "de" };

/** Admin-only campaign history; addresses are never returned by this management API. */
export async function GET(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  const campaigns = await db.select({
    id: marketingCampaigns.id,
    titleNl: marketingCampaigns.titleNl,
    titleDe: marketingCampaigns.titleDe,
    createdAt: marketingCampaigns.createdAt,
    total: count(communicationEmailOutbox.id),
    pending: sql<number>`count(*) FILTER (WHERE ${communicationEmailOutbox.status} = 'pending')`.mapWith(Number),
    sending: sql<number>`count(*) FILTER (WHERE ${communicationEmailOutbox.status} = 'sending')`.mapWith(Number),
    sent: sql<number>`count(*) FILTER (WHERE ${communicationEmailOutbox.status} = 'sent')`.mapWith(Number),
    skipped: sql<number>`count(*) FILTER (WHERE ${communicationEmailOutbox.status} = 'skipped')`.mapWith(Number),
  }).from(marketingCampaigns)
    .leftJoin(communicationEmailOutbox, eq(communicationEmailOutbox.campaignId, marketingCampaigns.id))
    .groupBy(marketingCampaigns.id)
    .orderBy(desc(marketingCampaigns.createdAt))
    .limit(50);

  return NextResponse.json({ campaigns }, { headers: privateHeaders });
}

/**
 * Creates an immutable bilingual campaign and queues one idempotent outbox item
 * for each currently consented campaign subscriber. Delivery rechecks consent.
 */
export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);

  const body = await readBoundedJson(req, 32_768);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = adminMarketingCampaignSchema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);
  const input = parsed.data;

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(marketingCampaigns)
      .where(eq(marketingCampaigns.requestKey, input.requestKey)).limit(1);
    if (existing) {
      const sameContent = existing.titleNl === input.titleNl && existing.titleDe === input.titleDe &&
        JSON.stringify(existing.paragraphsNl) === JSON.stringify(input.paragraphsNl) &&
        JSON.stringify(existing.paragraphsDe) === JSON.stringify(input.paragraphsDe);
      if (!sameContent) return { conflict: true as const };
      const [queued] = await tx.select({ value: count(communicationEmailOutbox.id) })
        .from(communicationEmailOutbox).where(eq(communicationEmailOutbox.campaignId, existing.id));
      return { conflict: false as const, campaignId: existing.id, created: false, queued: queued?.value ?? 0 };
    }

    const accountRows = await tx.select({ id: users.id, email: users.email, locale: users.preferredLocale })
      .from(users)
      .where(and(
        eq(users.campaignEmailsEnabled, true),
        isNotNull(users.marketingConsentAt),
        isNull(users.marketingWithdrawnAt),
      ))
      .limit(MAX_CAMPAIGN_RECIPIENTS + 1);
    const linkedAccount = tx.select({ id: users.id }).from(users).where(eq(users.email, emailLeads.email));
    const leadRows = await tx.select({ id: emailLeads.id, email: emailLeads.email, locale: emailLeads.locale })
      .from(emailLeads)
      .where(and(
        eq(emailLeads.campaignEmailsEnabled, true),
        isNotNull(emailLeads.confirmedAt),
        isNull(emailLeads.unsubscribedAt),
        notExists(linkedAccount),
      ))
      .limit(MAX_CAMPAIGN_RECIPIENTS + 1);

    const recipients: Recipient[] = [
      ...accountRows.filter((row) => isDeliverableEmail(row.email)).map((row) => ({
        audience: "user" as const,
        id: row.id,
        locale: row.locale,
      })),
      ...leadRows.filter((row) => isDeliverableEmail(row.email)).map((row) => ({
        audience: "lead" as const,
        id: row.id,
        locale: row.locale,
      })),
    ];
    if (accountRows.length > MAX_CAMPAIGN_RECIPIENTS || leadRows.length > MAX_CAMPAIGN_RECIPIENTS ||
        recipients.length > MAX_CAMPAIGN_RECIPIENTS) {
      return { conflict: false as const, tooMany: true as const };
    }

    const [campaign] = await tx.insert(marketingCampaigns).values({
      requestKey: input.requestKey,
      titleNl: input.titleNl,
      titleDe: input.titleDe,
      paragraphsNl: input.paragraphsNl,
      paragraphsDe: input.paragraphsDe,
    }).onConflictDoNothing({ target: marketingCampaigns.requestKey }).returning({ id: marketingCampaigns.id });

    // A concurrent retry can win the unique request key after our initial read.
    if (!campaign) return { conflict: false as const, retry: true as const };

    let queued = 0;
    for (let offset = 0; offset < recipients.length; offset += INSERT_BATCH_SIZE) {
      const batch = recipients.slice(offset, offset + INSERT_BATCH_SIZE).map((recipient) => ({
        eventKey: `marketing-campaign:${campaign.id}:${recipient.audience}:${recipient.id}`,
        kind: "campaign" as const,
        userId: recipient.audience === "user" ? recipient.id : null,
        leadId: recipient.audience === "lead" ? recipient.id : null,
        campaignId: campaign.id,
        locale: recipient.locale,
      }));
      if (!batch.length) continue;
      const inserted = await tx.insert(communicationEmailOutbox).values(batch)
        .onConflictDoNothing({ target: communicationEmailOutbox.eventKey })
        .returning({ id: communicationEmailOutbox.id });
      queued += inserted.length;
    }

    return { conflict: false as const, campaignId: campaign.id, created: true, queued };
  });

  if (result.conflict) return apiError("campaign_idempotency_conflict", 409);
  if ("tooMany" in result && result.tooMany) return apiError("campaign_recipient_limit", 413);
  if ("retry" in result && result.retry) return apiError("campaign_retry", 409);
  return NextResponse.json({
    ok: true,
    campaignId: result.campaignId,
    created: result.created,
    queued: result.queued,
  }, { status: result.created ? 201 : 200, headers: privateHeaders });
}
