import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { resolveStripe } from "@/lib/payments";
import { syncCatalogToStripe } from "@/lib/stripe-catalog";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/settings/sync-stripe — idempotently syncs CB-OFFICE products,
 * prices, and the NIEUWJAAR2027 promo code into the configured Stripe account
 * using the server-side encrypted Stripe secret key.
 */
export async function POST(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("admin_unauthorized", 401);
  const stripe = await resolveStripe();
  if (!stripe) return apiError("stripe_not_configured", 503);
  try {
    const result = await syncCatalogToStripe(stripe);
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Stripe sync failed";
    return NextResponse.json({ ok: false, message }, { status: 502, headers: { "Cache-Control": "private, no-store" } });
  }
}
