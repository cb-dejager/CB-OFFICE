import { z } from "zod";
import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { apiError } from "@/lib/api";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { dryRunProduct } from "@/lib/postal/deutsche-post/tariff-dry-run";
import { ProductsApiError } from "@/lib/postal/deutsche-post/products";
import { getResolvedSettings } from "@/lib/system-settings";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
const quantity = z.number().int().positive().max(1_000_000);
const schema = z.object({ externalId: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/), shipment: z.object({ weightG: quantity, lengthMm: quantity, widthMm: quantity, heightMm: quantity }).strict() }).strict();
const headers = { "Cache-Control": "private, no-store" };

/** Explicit admin-only diagnostic. No quote, approval, order, or stamp purchase. */
export async function POST(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  const parsedBody = await readBoundedJson(req, 2048);
  if (!parsedBody.ok) return apiError("invalid_input", parsedBody.status);
  const parsed = schema.safeParse(parsedBody.value);
  if (!parsed.success) return apiError("invalid_input", 422);
  const limit = rateLimit("deutsche-post-products-test", 10, 60_000);
  if (!limit.allowed) return rateLimitedResponse(limit);
  const { deutschePostClientId } = await getResolvedSettings();
  if (!deutschePostClientId) return NextResponse.json({ ok: false, reason: "not_configured" }, { headers });
  try {
    const result = await dryRunProduct({ ...parsed.data, apiKey: deutschePostClientId });
    return NextResponse.json(result, { headers });
  } catch (error) {
    return NextResponse.json({ ok: false, reason: error instanceof ProductsApiError ? error.code : "network_error" }, { headers });
  }
}
