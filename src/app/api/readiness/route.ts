import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { isProduction } from "@/lib/provider-errors";
import { getReadiness } from "@/lib/readiness";

export const dynamic = "force-dynamic";

/**
 * GET /api/readiness – which services a user can count on right now.
 * Which setting is missing is operator information: see /api/admin/readiness.
 */
export async function GET() {
  if (!(await getCurrentUser())) return apiError("unauthorized", 401);
  const { items } = await getReadiness();
  const ready = (id: string) => items.some((item) => item.id === id && item.ready);
  return NextResponse.json(
    // Outside production the example mode answers without an AI provider.
    { ai: ready("ai") || !isProduction(), payments: ready("stripe"), email: ready("smtp") },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
