import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await destroySession(req);
  const headers = { "Cache-Control": "no-store" };
  // A plain form post (submitted before the page became interactive) needs a
  // page to land on. The relative target can never leave this origin.
  if (req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
    return new NextResponse(null, { status: 303, headers: { ...headers, Location: "/" } });
  }
  return NextResponse.json({ ok: true }, { headers });
}
