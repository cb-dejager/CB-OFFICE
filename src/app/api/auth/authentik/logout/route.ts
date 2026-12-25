import { NextResponse } from "next/server";
import { destroyAdminSession } from "@/lib/auth/admin";
import {
  clearAuthentikBridgeCookies,
  invalidateAuthentikSession,
} from "@/lib/auth/authentik";
import { destroySession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** POST /api/auth/authentik/logout — terminates Authentik IdP + CB-OFFICE sessions. */
export async function POST(req: Request) {
  await Promise.allSettled([
    invalidateAuthentikSession(req),
    destroySession(req),
    destroyAdminSession(req),
  ]);
  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  await clearAuthentikBridgeCookies(res, req);
  return res;
}
