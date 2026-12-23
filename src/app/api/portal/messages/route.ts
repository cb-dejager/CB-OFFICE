import { z } from "zod";
import { db } from "@/db";
import { portalMessages } from "@/db/schema";
import { apiError, parseBody } from "@/lib/api";
import { recordActivity } from "@/lib/audit";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { ownedCase, portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  caseId: z.string().uuid().nullable().default(null),
  subject: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(5000),
});

export async function POST(req: Request) {
  const { user, error } = await portalUser(req);
  if (error) return error;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  if (parsed.data.caseId && !(await ownedCase(user.id, parsed.data.caseId))) return apiError("not_found", 404);
  const limit = rateLimit(`portal-message:${user.id}`, 30, 3_600_000);
  if (!limit.allowed) return rateLimitedResponse(limit, "too_many_requests");
  const [row] = await db.insert(portalMessages).values({ ...parsed.data, userId: user.id, sender: "user" }).returning({ id: portalMessages.id });
  void recordActivity({ userId: user.id, action: "portal.message.send", detail: { id: row.id } });
  return privateJson({ id: row.id }, 201);
}
