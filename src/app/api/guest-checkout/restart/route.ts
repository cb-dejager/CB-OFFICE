import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { guestOrderDrafts, orders } from "@/db/schema";
import { apiError } from "@/lib/api";
import { clearCookieOptions } from "@/lib/auth/cookies";
import { GUEST_CHECKOUT_COOKIE, isSameOriginMutation, readGuestSession } from "@/lib/guest-checkout";
import { cancelPendingOrder, resolveStripe, type PendingPaymentResult } from "@/lib/payments";

export const dynamic = "force-dynamic";

/**
 * POST /api/guest-checkout/restart – lets a guest send another letter.
 *
 * One guest session belongs to exactly one order, so a new letter needs a new
 * session. A paid order is untouched and keeps being processed; an unpaid one is
 * closed at Stripe first, so it cannot be paid by accident afterwards.
 */
export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  const access = await readGuestSession(true);
  if (access) {
    const [order] = await db.select({ id: orders.id, status: orders.status, stripeSessionId: orders.stripeSessionId })
      .from(orders).where(eq(orders.guestSessionId, access.session.id)).limit(1);
    if (order?.status === "pending_payment") {
      let result: PendingPaymentResult;
      try { result = await cancelPendingOrder(order, await resolveStripe()); }
      catch { return apiError("payment_status_unknown", 503); }
      if (result.state === "paid") return apiError("order_already_paid", 409);
      if (result.state === "processing") return apiError("payment_pending", 409);
      if (result.state !== "cancelled") return apiError("payment_status_unknown", 503);
    }
    // The order keeps its own encrypted copy; the temporary upload is no longer needed.
    if (!access.session.claimedByUserId) {
      await db.delete(guestOrderDrafts).where(eq(guestOrderDrafts.guestSessionId, access.session.id));
    }
  }
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  response.cookies.set(GUEST_CHECKOUT_COOKIE, "", await clearCookieOptions(req));
  return response;
}
