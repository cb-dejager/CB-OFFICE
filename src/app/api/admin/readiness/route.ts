import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { isAdminAuthenticated } from "@/lib/auth/admin";
import { getReadiness } from "@/lib/readiness";

export const dynamic = "force-dynamic";

/** GET /api/admin/readiness – exactly which settings still have to be completed. */
export async function GET(req: Request) {
  if (!(await isAdminAuthenticated(req))) return apiError("unauthorized", 401);
  return NextResponse.json(await getReadiness(), { headers: { "Cache-Control": "no-store, max-age=0" } });
}
