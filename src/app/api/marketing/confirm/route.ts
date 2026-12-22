import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { communicationEmailOutbox, emailLeads } from "@/db/schema";
import { apiError } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/guest-checkout";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { verifyMarketingEmailToken } from "@/lib/marketing-email-tokens";
import { marketingConfirmSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "no-store" };

/** Activate only the exact lead consent revision linked in the confirmation email. */
export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  const body = await readBoundedJson(req, 2048);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = marketingConfirmSchema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);
  const verified = verifyMarketingEmailToken(parsed.data.token, { audience: "lead", action: "confirm" });
  if (!verified) return apiError("invalid_confirmation_link", 400);

  const result = await db.transaction(async (tx) => {
    const [lead] = await tx.select({
      id: emailLeads.id,
      locale: emailLeads.locale,
      tipsEmailsEnabled: emailLeads.tipsEmailsEnabled,
      confirmedAt: emailLeads.confirmedAt,
      unsubscribedAt: emailLeads.unsubscribedAt,
      confirmationRevision: emailLeads.confirmationRevision,
    }).from(emailLeads).where(eq(emailLeads.id, verified.id)).for("update");
    if (!lead || lead.confirmationRevision !== verified.version || lead.unsubscribedAt) return "invalid" as const;
    if (lead.confirmedAt) return "confirmed" as const;

    const now = new Date();
    const [confirmed] = await tx.update(emailLeads).set({ confirmedAt: now, updatedAt: now })
      .where(and(
        eq(emailLeads.id, lead.id),
        eq(emailLeads.confirmationRevision, verified.version),
        isNull(emailLeads.confirmedAt),
        isNull(emailLeads.unsubscribedAt),
      )).returning({ id: emailLeads.id });
    if (!confirmed) return "invalid" as const;

    if (lead.tipsEmailsEnabled) {
      await tx.insert(communicationEmailOutbox).values({
        eventKey: `tips-lead:${lead.id}:${verified.version}`,
        kind: "tips",
        leadId: lead.id,
        locale: lead.locale,
      }).onConflictDoNothing({ target: communicationEmailOutbox.eventKey });
    }
    return "confirmed" as const;
  });

  if (result === "invalid") return apiError("invalid_confirmation_link", 400);
  return NextResponse.json({ ok: true }, { headers: privateHeaders });
}
