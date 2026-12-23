import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityLog, communicationEmailOutbox, emailLeads, users } from "@/db/schema";
import { apiError } from "@/lib/api";
import { adminAccess } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";

/** GET /api/admin/activity – activity trail, outbound email log and lead funnel. */
export async function GET(req: Request) {
  const access = await adminAccess(req);
  if (!access) return apiError("admin_unauthorized", 401);

  const [activity, emails, funnel] = await Promise.all([
    db
      .select({
        id: activityLog.id,
        action: activityLog.action,
        detail: activityLog.detail,
        ip: activityLog.ip,
        userId: activityLog.userId,
        createdAt: activityLog.createdAt,
      })
      .from(activityLog)
      .orderBy(desc(activityLog.createdAt))
      .limit(120),
    db
      .select({
        id: communicationEmailOutbox.id,
        kind: communicationEmailOutbox.kind,
        status: communicationEmailOutbox.status,
        createdAt: communicationEmailOutbox.createdAt,
        sentAt: communicationEmailOutbox.sentAt,
        toEmail: sql<string | null>`coalesce(${emailLeads.email}, ${users.email})`,
      })
      .from(communicationEmailOutbox)
      .leftJoin(emailLeads, eq(emailLeads.id, communicationEmailOutbox.leadId))
      .leftJoin(users, eq(users.id, communicationEmailOutbox.userId))
      .orderBy(desc(communicationEmailOutbox.createdAt))
      .limit(120),
    db
      .select({
        total: sql<number>`count(*)::int`,
        confirmed: sql<number>`coalesce(sum(case when ${emailLeads.confirmedAt} is not null then 1 else 0 end), 0)::int`,
        unsubscribed: sql<number>`coalesce(sum(case when ${emailLeads.unsubscribedAt} is not null then 1 else 0 end), 0)::int`,
      })
      .from(emailLeads),
  ]);

  const bySource = await db
    .select({
      source: emailLeads.source,
      count: sql<number>`count(*)::int`,
    })
    .from(emailLeads)
    .groupBy(emailLeads.source)
    .orderBy(desc(sql`count(*)`));

  return NextResponse.json({ activity, emails, funnel: { ...funnel[0], bySource } });
}
