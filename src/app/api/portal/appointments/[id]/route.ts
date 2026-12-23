import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { portalAppointments } from "@/db/schema";
import { apiError } from "@/lib/api";
import { UUID, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

/** Cancels; the row stays as part of the record. */
export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const { id } = await context.params;
  if (!UUID.test(id)) return apiError("not_found", 404);
  const updated = await db.update(portalAppointments).set({ status: "cancelled" })
    .where(and(eq(portalAppointments.id, id), eq(portalAppointments.userId, user.id), ne(portalAppointments.status, "cancelled")))
    .returning({ id: portalAppointments.id });
  return updated.length ? privateJson({ ok: true }) : apiError("not_found", 404);
}
