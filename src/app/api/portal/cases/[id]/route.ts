import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { portalApplications, portalCases } from "@/db/schema";
import { apiError, parseBody } from "@/lib/api";
import { ownedCase, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

const schema = z.object({ status: z.enum(["open", "closed"]) });

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const row = await ownedCase(user.id, (await context.params).id);
  if (!row) return apiError("not_found", 404);
  if (parsed.data.status === "closed") {
    const running = await db.select({ id: portalApplications.id }).from(portalApplications)
      .where(and(eq(portalApplications.caseId, row.id), inArray(portalApplications.status, ["submitted", "in_review", "needs_info"]))).limit(1);
    if (running.length) return apiError("case_has_running_application", 409);
  }
  await db.update(portalCases).set({ status: parsed.data.status, updatedAt: new Date() }).where(eq(portalCases.id, row.id));
  return privateJson({ ok: true });
}
