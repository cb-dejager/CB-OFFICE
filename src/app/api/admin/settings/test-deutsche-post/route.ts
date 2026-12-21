import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { fetchProductsCatalogue, ProductsApiError } from "@/lib/postal/deutsche-post/products";
import { getResolvedSettings } from "@/lib/system-settings";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Explicit, admin-only, read-only connectivity check. Never purchases postage. */
export async function POST(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  // Process-local guard; a shared limiter is required for multi-instance deployment.
  const limit = rateLimit("deutsche-post-products-test", 10, 60_000);
  if (!limit.allowed) return rateLimitedResponse(limit);
  const { deutschePostClientId } = await getResolvedSettings();
  if (!deutschePostClientId) return NextResponse.json({ success: false, reason: "not_configured" }, { headers: { "Cache-Control": "private, no-store" } });
  try {
    const catalogue = await fetchProductsCatalogue(deutschePostClientId);
    return NextResponse.json({ success: true, count: catalogue.shortSalesProducts.length }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const reason = error instanceof ProductsApiError ? error.code : "network_error";
    return NextResponse.json({ success: false, reason }, { headers: { "Cache-Control": "private, no-store" } });
  }
}
