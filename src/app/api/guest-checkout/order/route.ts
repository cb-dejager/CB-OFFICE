import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { orderDocuments, orders } from "@/db/schema";
import { apiError } from "@/lib/api";
import { readGuestSession } from "@/lib/guest-checkout";
import { applyCheckoutSession, resolveStripe } from "@/lib/payments";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const access = await readGuestSession();
  if (!access) return apiError("guest_session_required", 401);
  const [orderRow] = await db.select({ order: orders, documentName: orderDocuments.filename, documentPages: orderDocuments.pageCount })
    .from(orders).leftJoin(orderDocuments, eq(orderDocuments.orderId, orders.id))
    .where(eq(orders.guestSessionId, access.session.id)).limit(1);
  if (!orderRow) return apiError("not_found", 404);

  const requestedSessionId = new URL(req.url).searchParams.get("session_id");
  if (requestedSessionId) {
    if (!/^cs_(?:test_)?[A-Za-z0-9_]{1,240}$/.test(requestedSessionId) || requestedSessionId !== orderRow.order.stripeSessionId) return apiError("not_found", 404);
    const stripe = await resolveStripe();
    if (stripe) {
      try {
        const session = await stripe.checkout.sessions.retrieve(requestedSessionId);
        if (session.metadata?.guestSessionId === access.session.id && session.metadata?.orderId === orderRow.order.id) {
          await applyCheckoutSession(session);
        }
      } catch {
        // The redirect page remains usable while Stripe is temporarily unavailable;
        // its durable webhook can still update the order state.
      }
    }
  }

  const [current] = await db.select({ order: orders, documentName: orderDocuments.filename, documentPages: orderDocuments.pageCount })
    .from(orders).leftJoin(orderDocuments, eq(orderDocuments.orderId, orders.id))
    .where(and(eq(orders.id, orderRow.order.id), eq(orders.guestSessionId, access.session.id))).limit(1);
  if (!current) return apiError("not_found", 404);
  const order = current.order;
  return NextResponse.json({
    order: {
      id: order.id,
      title: order.snapshot.title,
      status: order.status,
      amountCents: order.amountCents,
      currency: order.currency,
      shippingMethod: order.shippingMethod,
      createdAt: order.createdAt.toISOString(),
      paidAt: order.paidAt?.toISOString() ?? null,
      sentAt: order.sentAt?.toISOString() ?? null,
      trackingCode: order.trackingCode,
      filename: current.documentName,
      pageCount: current.documentPages,
      canDownload: order.status === "paid" || order.status === "sent",
    },
  }, { headers: { "Cache-Control": "private, no-store" } });
}
