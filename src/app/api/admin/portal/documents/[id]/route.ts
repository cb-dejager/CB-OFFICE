import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { portalDocuments } from "@/db/schema";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { recordActivity } from "@/lib/audit";
import { documentDownload } from "@/lib/portal/documents";
import { portalEnabled } from "@/lib/portal/flag";
import { UUID } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

/** Staff can open only documents the customer actually submitted. */
export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  if (!portalEnabled()) return apiError("not_found", 404);
  if (!(await isAdminAuthenticated(req))) return apiError("unauthorized", 401);
  const { id } = await context.params;
  if (!UUID.test(id)) return apiError("not_found", 404);
  const [row] = await db.select().from(portalDocuments).where(and(eq(portalDocuments.id, id), isNotNull(portalDocuments.lockedAt))).limit(1);
  if (!row) return apiError("not_found", 404);
  void recordActivity({ action: "portal.staff.document_open", detail: { id } });
  return documentDownload(row);
}
