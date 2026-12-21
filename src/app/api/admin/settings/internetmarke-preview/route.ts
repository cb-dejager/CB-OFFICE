import { z } from "zod";
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { previewInternetmarke } from "@/lib/postal/deutsche-post/internetmarke-auth";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { getResolvedSettings } from "@/lib/system-settings";

export const dynamic = "force-dynamic";
const schema = z.object({ productCode: z.number().int().min(1).max(2_147_483_647) }).strict();

/** Admin-only, validate=true preview. Never buys a stamp or accepts addresses. */
export async function POST(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  const body = await readBoundedJson(req, 512);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);
  const limit = rateLimit("internetmarke-auth-test", 5, 60_000);
  if (!limit.allowed) return rateLimitedResponse(limit);
  const settings = await getResolvedSettings();
  const result = await previewInternetmarke({ clientId: settings.deutschePostClientId, clientSecret: settings.deutschePostClientSecret, username: settings.deutschePostUsername, password: settings.deutschePostPassword }, parsed.data.productCode);
  return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
