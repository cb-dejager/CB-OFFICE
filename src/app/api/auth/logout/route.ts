import { NextResponse } from "next/server";
import { destroyAdminSession } from "@/lib/auth/admin";
import {
  clearAuthentikBridgeCookies,
  invalidateAuthentikSession,
} from "@/lib/auth/authentik";
import { destroySession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await Promise.allSettled([
    destroySession(req),
    destroyAdminSession(req),
    invalidateAuthentikSession(req),
  ]);
  const headers = { "Cache-Control": "no-store" };
  // A plain form post (submitted before the page became interactive) needs a
  // page to land on. The relative target can never leave this origin.
  const res = req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")
    ? new NextResponse(null, { status: 303, headers: { ...headers, Location: "/" } })
    : NextResponse.json({ ok: true }, { headers });
  await clearAuthentikBridgeCookies(res, req);
  return res;
}
