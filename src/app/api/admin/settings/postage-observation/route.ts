import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { postalPostageJobs } from "@/db/schema";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { observeInternetmarkeCart } from "@/lib/postal/deutsche-post/internetmarke-auth";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { getResolvedSettings } from "@/lib/system-settings";
import { UUID_RE } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const schema = z.object({ jobId: z.string().regex(UUID_RE) }).strict();

/** Explicit admin-only observation; local job ID is never used as a provider ID. */
export async function POST(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  const body = await readBoundedJson(req, 512);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);
  const limit = rateLimit("postal-observation", 5, 60_000);
  if (!limit.allowed) return rateLimitedResponse(limit);
  try {
    const [job] = await db.select({ cartId: postalPostageJobs.providerCartId }).from(postalPostageJobs)
      .where(and(eq(postalPostageJobs.id, parsed.data.jobId), inArray(postalPostageJobs.state, ["checkout_started", "unknown"]))).limit(1);
    if (!job?.cartId) return Response.json({ ok: false, reason: "not_available" }, { headers });
    const settings = await getResolvedSettings();
    const result = await observeInternetmarkeCart({ clientId: settings.deutschePostClientId, clientSecret: settings.deutschePostClientSecret, username: settings.deutschePostUsername, password: settings.deutschePostPassword }, job.cartId);
    return Response.json(result, { headers });
  } catch { return Response.json({ ok: false, reason: "unavailable" }, { status: 503, headers }); }
}
