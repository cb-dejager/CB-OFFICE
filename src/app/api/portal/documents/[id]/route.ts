import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { portalDocuments } from "@/db/schema";
import { apiError } from "@/lib/api";
import { documentDownload } from "@/lib/portal/documents";
import { UUID, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(req: Request, context: Context) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const { id } = await context.params;
  if (!UUID.test(id)) return apiError("not_found", 404);
  const [row] = await db.select().from(portalDocuments).where(and(eq(portalDocuments.id, id), eq(portalDocuments.userId, user.id))).limit(1);
  return row ? documentDownload(row) : apiError("not_found", 404);
}

export async function DELETE(req: Request, context: Context) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const { id } = await context.params;
  if (!UUID.test(id)) return apiError("not_found", 404);
  const mine = and(eq(portalDocuments.id, id), eq(portalDocuments.userId, user.id));
  const removed = await db.delete(portalDocuments).where(and(mine, isNull(portalDocuments.lockedAt))).returning({ id: portalDocuments.id });
  if (removed.length) return privateJson({ ok: true });
  const [exists] = await db.select({ id: portalDocuments.id }).from(portalDocuments).where(mine).limit(1);
  return exists ? apiError("document_locked", 409) : apiError("not_found", 404);
}
