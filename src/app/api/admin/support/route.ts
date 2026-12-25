import { NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activityLog } from "@/db/schema";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/support — returns recent support inquiries and digital
 * Widerruf submissions recorded in `activity_log` for admin follow-up.
 */
export async function GET(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);

  const rows = await db
    .select({
      id: activityLog.id,
      action: activityLog.action,
      detail: activityLog.detail,
      createdAt: activityLog.createdAt,
    })
    .from(activityLog)
    .where(inArray(activityLog.action, ["support.inquiry", "legal.widerruf"]))
    .orderBy(desc(activityLog.createdAt))
    .limit(100);

  const items = rows.map((row) => {
    const d = (row.detail ?? {}) as Record<string, unknown>;
    const kind = row.action === "legal.widerruf" ? "widerruf" : "support";
    return {
      id: row.id,
      kind,
      reference: String(d.ticketId ?? d.reference ?? row.id.slice(0, 8)),
      email: typeof d.email === "string" ? d.email : "",
      name: typeof d.name === "string" ? d.name : null,
      topic: typeof d.topic === "string" ? d.topic : null,
      orderRef: typeof d.orderRef === "string" ? d.orderRef : null,
      address: typeof d.address === "string" ? d.address : null,
      message: typeof d.message === "string" ? d.message : typeof d.reason === "string" ? d.reason : "",
      locale: typeof d.locale === "string" ? d.locale : "de",
      createdAt: row.createdAt.toISOString(),
    };
  });

  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}
