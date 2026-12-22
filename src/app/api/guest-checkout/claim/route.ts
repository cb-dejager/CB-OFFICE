import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { guestOrderSessions, orders } from "@/db/schema";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { readGuestSession, isSameOriginMutation, GUEST_CHECKOUT_COOKIE } from "@/lib/guest-checkout";
import { clearCookieOptions } from "@/lib/auth/cookies";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);
  const access = await readGuestSession(true);
  if (!access) return apiError("guest_session_required", 401);

  const result = await db.transaction(async (tx) => {
    const [session] = await tx.select().from(guestOrderSessions)
      .where(eq(guestOrderSessions.id, access.session.id)).for("update").limit(1);
    if (!session || session.expiresAt <= new Date()) return { error: "guest_session_required" as const, status: 401 };
    if (session.claimedByUserId && session.claimedByUserId !== user.id) return { error: "guest_order_claimed" as const, status: 409 };

    const rows = await tx.select({ id: orders.id, userId: orders.userId, senderEmail: orders.snapshot })
      .from(orders).where(eq(orders.guestSessionId, session.id)).for("update");
    if (!rows.length) return { error: "not_found" as const, status: 404 };
    if (rows.some((row) => row.senderEmail.sender.email.trim().toLowerCase() !== user.email.trim().toLowerCase())) {
      return { error: "guest_account_email_mismatch" as const, status: 403 };
    }
    if (rows.some((row) => row.userId && row.userId !== user.id)) return { error: "guest_order_claimed" as const, status: 409 };
    await tx.update(orders).set({ userId: user.id, updatedAt: new Date() }).where(and(
      eq(orders.guestSessionId, session.id),
      isNull(orders.userId),
    ));
    await tx.update(guestOrderSessions).set({ claimedByUserId: user.id }).where(eq(guestOrderSessions.id, session.id));
    return { linkedOrders: rows.length };
  });
  if (result.error) return apiError(result.error, result.status ?? 500);

  const response = NextResponse.json({ ok: true, linkedOrders: result.linkedOrders }, { headers: { "Cache-Control": "private, no-store" } });
  response.cookies.set(GUEST_CHECKOUT_COOKIE, "", await clearCookieOptions(req));
  return response;
}
