import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { resolveCheckoutOutcome } from "@/lib/payments";

export const dynamic = "force-dynamic";

/** GET /api/checkout/outcome – verifies payment outcome for the signed-in user. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return apiError("unauthorized", 401);

  const params = new URL(req.url).searchParams;
  const outcome = await resolveCheckoutOutcome({
    sessionId: params.get("session_id"),
    orderId: params.get("order"),
    plan: params.get("plan"),
    credits: params.get("credits"),
  }, user);

  return NextResponse.json({ outcome }, { headers: { "Cache-Control": "no-store" } });
}
