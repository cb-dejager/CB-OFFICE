import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { testInternetmarkeAuthentication } from "@/lib/postal/deutsche-post/internetmarke-auth";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { getResolvedSettings } from "@/lib/system-settings";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  // Locally limits repeated credential attempts; multi-instance production needs a shared limiter.
  const limit = rateLimit("internetmarke-auth-test", 5, 60_000);
  if (!limit.allowed) return rateLimitedResponse(limit);
  const settings = await getResolvedSettings();
  const result = await testInternetmarkeAuthentication({ clientId: settings.deutschePostClientId, clientSecret: settings.deutschePostClientSecret, username: settings.deutschePostUsername, password: settings.deutschePostPassword });
  return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
