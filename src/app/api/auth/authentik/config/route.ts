import { NextResponse } from "next/server";
import { getAuthentikConfig } from "@/lib/auth/authentik";

export const dynamic = "force-dynamic";

/** GET /api/auth/authentik/config — public non-secret configuration flags for /login. */
export async function GET() {
  const config = getAuthentikConfig();
  if (!config) {
    return NextResponse.json(
      { enabled: false, enrollmentEnabled: false, flowSlug: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(
    {
      enabled: true,
      enrollmentEnabled: Boolean(config.enrollmentFlowSlug),
      flowSlug: config.flowSlug,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
