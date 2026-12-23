import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { apiError, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { cancelPendingOrder, resolveStripe, type PendingPaymentResult } from "@/lib/payments";
import { toOrderDto } from "@/lib/serializers";
import { UUID_RE, orderActionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/orders/:id  { action: "cancel" } – only unpaid orders can be cancelled. */
export async function PATCH(req: Request, { params }: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);

  const { id } = await params;
  if (!UUID_RE.test(id)) return apiError("invalid_id", 400);

  const parsed = await parseBody(req, orderActionSchema);
  if (!parsed.ok) return parsed.response;

  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.userId, user.id)))
    .limit(1);

  if (!order) return apiError("not_found", 404);
  if (order.status !== "pending_payment") return apiError("order_not_cancellable", 409);

  let result: PendingPaymentResult;
  try {
    result = await cancelPendingOrder(order, await resolveStripe());
  } catch (error) {
    console.error("[orders] could not close the payment page", error instanceof Error ? error.name : "unknown");
    return apiError("payment_status_unknown", 503);
  }
  if (result.state === "paid") return apiError("order_already_paid", 409);
  if (result.state === "processing") return apiError("payment_pending", 409);
  if (result.state !== "cancelled") return apiError("payment_status_unknown", 503);

  const [updated] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.userId, user.id)))
    .limit(1);
  if (!updated) return apiError("not_found", 404);
  return NextResponse.json(toOrderDto(updated));
}
