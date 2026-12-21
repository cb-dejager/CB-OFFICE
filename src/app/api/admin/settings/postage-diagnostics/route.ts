import { asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { postalPostageJobs } from "@/db/schema";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

/** Read-only visibility for the disconnected experimental ledger; not reconciliation. */
export async function GET(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  try {
    const rows = await db.select({ id: postalPostageJobs.id, orderId: postalPostageJobs.orderId, state: postalPostageJobs.state, startedAt: postalPostageJobs.startedAt, cartRecordedAt: postalPostageJobs.cartRecordedAt, checkoutStartedAt: postalPostageJobs.checkoutStartedAt, unknownAt: postalPostageJobs.unknownAt })
      .from(postalPostageJobs)
      .where(inArray(postalPostageJobs.state, ["attempting", "cart_ready", "checkout_started", "unknown"]))
      .orderBy(asc(postalPostageJobs.startedAt), asc(postalPostageJobs.id)).limit(101);
    return Response.json({ items: rows.slice(0, 100), truncated: rows.length > 100 }, { headers });
  } catch {
    return Response.json({ error: "diagnostics_unavailable" }, { status: 503, headers });
  }
}
