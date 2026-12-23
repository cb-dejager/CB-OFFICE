import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { portalApplications } from "@/db/schema";
import { apiError, parseBody } from "@/lib/api";
import { cleanData, fieldErrors, isEditable } from "@/lib/portal/model";
import { ownedApplication, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

const schema = z.object({ data: z.record(z.string(), z.string().max(4000)), revision: z.number().int().positive() });
type Context = { params: Promise<{ id: string }> };

/** Saves a draft. Incomplete is fine; malformed values are not stored. */
export async function PATCH(req: Request, context: Context) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const row = await ownedApplication(user.id, (await context.params).id);
  if (!row) return apiError("not_found", 404);
  if (!isEditable(row.status)) return apiError("not_editable", 409);
  const data = cleanData(row.type, parsed.data.data);
  if (Object.keys(fieldErrors(row.type, data)).length) return apiError("invalid_input", 422);
  const updated = await db.update(portalApplications)
    .set({ data, revision: parsed.data.revision + 1, updatedAt: new Date() })
    .where(and(eq(portalApplications.id, row.id), eq(portalApplications.revision, parsed.data.revision), eq(portalApplications.status, row.status)))
    .returning({ revision: portalApplications.revision });
  return updated.length ? privateJson({ revision: updated[0].revision }) : apiError("conflict", 409);
}

/** Only drafts that were never submitted can be deleted. */
export async function DELETE(req: Request, context: Context) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const row = await ownedApplication(user.id, (await context.params).id);
  if (!row) return apiError("not_found", 404);
  const removed = await db.delete(portalApplications)
    .where(and(eq(portalApplications.id, row.id), eq(portalApplications.status, "draft")))
    .returning({ id: portalApplications.id });
  return removed.length ? privateJson({ ok: true }) : apiError("not_editable", 409);
}
