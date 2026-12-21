import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { inspectProductsCatalogue, ProductsApiError } from "@/lib/postal/deutsche-post/products";
import { getResolvedSettings } from "@/lib/system-settings";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Only an explicit admin action makes this read-only provider request. */
export async function POST(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  const limit = rateLimit("deutsche-post-products-test", 10, 60_000);
  if (!limit.allowed) return rateLimitedResponse(limit);
  const { deutschePostClientId } = await getResolvedSettings();
  if (!deutschePostClientId) return NextResponse.json({ success: false, reason: "not_configured" }, { headers: { "Cache-Control": "private, no-store" } });
  try {
    const catalogue = await inspectProductsCatalogue(deutschePostClientId);
    return NextResponse.json({ success: true, ...catalogue, retrievedAt: new Date().toISOString() }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ success: false, reason: error instanceof ProductsApiError ? error.code : "network_error" }, { headers: { "Cache-Control": "private, no-store" } });
  }
}
