import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { lookupRdwVehicle } from "@/lib/rdw/client";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 401 });

  const limit = rateLimit(`rdw:${user.id}:${clientIp(req)}`, 30, 60 * 60_000);
  if (!limit.allowed) return NextResponse.json({ ok: false, code: "rate_limited" }, { status: 429 });

  const url = new URL(req.url);
  const kenteken = url.searchParams.get("kenteken") ?? undefined;
  const fin = url.searchParams.get("fin") ?? undefined;

  const result = await lookupRdwVehicle({ kenteken, fin });
  const status = result.ok
    ? 200
    : result.code === "not_found"
      ? 404
      : result.code === "upstream_unavailable" || result.code === "timeout"
        ? 503
        : 422;

  return NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
}
