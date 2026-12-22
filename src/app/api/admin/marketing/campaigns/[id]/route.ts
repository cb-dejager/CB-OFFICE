import { NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { communicationEmailOutbox, marketingCampaigns } from "@/db/schema";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { isSameOriginMutation } from "@/lib/guest-checkout";
import { UUID_RE } from "@/lib/validation";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ id: string }> };

/** Cancel queued messages. Any message already leased by the worker may still finish. */
export async function DELETE(req: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);

  const [campaign] = await db.select({ id: marketingCampaigns.id })
    .from(marketingCampaigns).where(eq(marketingCampaigns.id, id)).limit(1);
  if (!campaign) return apiError("not_found", 404);

  const cancelled = await db.update(communicationEmailOutbox).set({
    status: "skipped",
    leaseToken: null,
    leaseExpiresAt: null,
    lastError: "campaign_cancelled",
  }).where(and(
    eq(communicationEmailOutbox.campaignId, id),
    eq(communicationEmailOutbox.status, "pending"),
  )).returning({ id: communicationEmailOutbox.id });

  const [inFlight] = await db.select({ value: count(communicationEmailOutbox.id) })
    .from(communicationEmailOutbox).where(and(
      eq(communicationEmailOutbox.campaignId, id),
      eq(communicationEmailOutbox.status, "sending"),
    ));

  return NextResponse.json({
    ok: true,
    cancelled: cancelled.length,
    inFlight: inFlight?.value ?? 0,
  }, { headers: privateHeaders });
}
