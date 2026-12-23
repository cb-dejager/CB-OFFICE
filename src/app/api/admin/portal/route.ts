import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { portalApplications, portalAppointments, portalCases, portalDocuments, portalEvents, portalMessages, users } from "@/db/schema";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { recordActivity } from "@/lib/audit";
import { portalEnabled } from "@/lib/portal/flag";
import { crossSite, documentColumns, privateJson } from "@/lib/portal/server";
import { transition } from "@/lib/portal/workflow";

export const dynamic = "force-dynamic";

/** Staff queue. Drafts are never visible to staff. */
export async function GET(req: Request) {
  if (!portalEnabled()) return apiError("not_found", 404);
  if (!(await isAdminAuthenticated(req))) return apiError("unauthorized", 401);
  const applications = await db
    .select({
      id: portalApplications.id, type: portalApplications.type, status: portalApplications.status, data: portalApplications.data,
      submittedAt: portalApplications.submittedAt, updatedAt: portalApplications.updatedAt, userId: portalApplications.userId,
      caseId: portalApplications.caseId, reference: portalCases.reference, userName: users.name, userEmail: users.email,
    })
    .from(portalApplications)
    .innerJoin(portalCases, eq(portalCases.id, portalApplications.caseId))
    .innerJoin(users, eq(users.id, portalApplications.userId))
    // Only open work: finished requests must not fill up the limit and hide new ones.
    .where(inArray(portalApplications.status, ["submitted", "in_review", "needs_info"]))
    .orderBy(asc(portalApplications.submittedAt))
    .limit(200);
  const ids = applications.map((item) => item.id);
  const [events, documents, messages, appointments] = await Promise.all([
    ids.length ? db.select().from(portalEvents).where(inArray(portalEvents.applicationId, ids)).orderBy(asc(portalEvents.createdAt)) : [],
    ids.length ? db.select(documentColumns).from(portalDocuments).where(inArray(portalDocuments.applicationId, ids)) : [],
    db.select({ message: portalMessages, userName: users.name, userEmail: users.email }).from(portalMessages)
      .innerJoin(users, eq(users.id, portalMessages.userId)).orderBy(desc(portalMessages.createdAt)).limit(300),
    db.select({ appointment: portalAppointments, userName: users.name, userEmail: users.email }).from(portalAppointments)
      .innerJoin(users, eq(users.id, portalAppointments.userId)).where(eq(portalAppointments.status, "requested"))
      .orderBy(asc(portalAppointments.preferredDate)).limit(100),
  ]);
  return privateJson({ applications, events, documents, messages, appointments });
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("transition"), applicationId: z.string().uuid(), to: z.enum(["in_review", "needs_info", "completed"]), note: z.string().max(2000).default("") }),
  z.object({ action: z.literal("reply"), messageId: z.string().uuid(), body: z.string().trim().min(2).max(5000) }),
  z.object({ action: z.literal("confirm_appointment"), appointmentId: z.string().uuid(), confirmedFor: z.string().datetime() }),
]);

export async function POST(req: Request) {
  if (!portalEnabled()) return apiError("not_found", 404);
  if (crossSite(req)) return apiError("forbidden", 403);
  if (!(await isAdminAuthenticated(req))) return apiError("unauthorized", 401);
  // Not .strict(): the preview fallback may add `sessionToken` to the JSON body.
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("invalid_input", 422);
  const input = parsed.data;

  if (input.action === "transition") {
    const result = await transition({ actor: "staff", applicationId: input.applicationId, to: input.to, note: input.note });
    if (result !== "ok") return apiError(result, result === "not_found" ? 404 : 409);
  } else if (input.action === "reply") {
    const [original] = await db.select().from(portalMessages).where(eq(portalMessages.id, input.messageId)).limit(1);
    if (!original) return apiError("not_found", 404);
    const subject = original.subject.startsWith("Re: ") ? original.subject : `Re: ${original.subject}`.slice(0, 160);
    await db.insert(portalMessages).values({ userId: original.userId, caseId: original.caseId, sender: "staff", subject, body: input.body });
  } else {
    const updated = await db.update(portalAppointments).set({ status: "confirmed", confirmedFor: new Date(input.confirmedFor) })
      .where(and(eq(portalAppointments.id, input.appointmentId), eq(portalAppointments.status, "requested")))
      .returning({ id: portalAppointments.id });
    if (!updated.length) return apiError("conflict", 409);
  }
  void recordActivity({ action: `portal.staff.${input.action}`, detail: { id: input.action === "transition" ? input.applicationId : input.action === "reply" ? input.messageId : input.appointmentId } });
  return privateJson({ ok: true });
}
