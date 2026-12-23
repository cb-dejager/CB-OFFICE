import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { apiError, appBaseUrl } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { resolveStripe, resumePendingOrder, type PendingPaymentResult } from "@/lib/payments";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { UUID_RE } from "@/lib/validation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/orders/:id/pay – returns to the existing payment page of an unpaid order. */
export async function POST(req: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);
  const limit = rateLimit(`order-pay:${user.id}`, 20, 10 * 60 * 1000);
  if (!limit.allowed) return rateLimitedResponse(limit);

  const [order] = await db
    .select({ id: orders.id, status: orders.status, stripeSessionId: orders.stripeSessionId })
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.userId, user.id)))
    .limit(1);
  if (!order) return apiError("not_found", 404);
  if (order.status === "paid" || order.status === "sent") return apiError("order_already_paid", 409);
  if (order.status !== "pending_payment") return apiError("order_expired", 409);

  let result: PendingPaymentResult;
  try {
    result = await resumePendingOrder(order, await resolveStripe());
  } catch (error) {
    console.error("[orders] could not resume the payment", error instanceof Error ? error.name : "unknown");
    return apiError("payment_status_unknown", 503);
  }
  if (result.state === "open") return NextResponse.json({ url: result.url }, { headers: { "Cache-Control": "no-store" } });
  if (result.state === "paid") {
    const url = `${appBaseUrl(req)}/checkout/success?session_id=${encodeURIComponent(result.sessionId)}`;
    return NextResponse.json({ url, alreadyPaid: true }, { headers: { "Cache-Control": "no-store" } });
  }
  if (result.state === "processing") return apiError("payment_pending", 409);
  if (result.state === "cancelled") return apiError("order_expired", 409);
  return apiError("payment_status_unknown", 503);
}
