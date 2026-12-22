import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { processPendingOrderConfirmations } from "@/lib/order-confirmation-outbox";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function authorized(request: Request, expectedSecret: string): boolean {
  const authorization = request.headers.get("authorization") ?? "";
  const match = /^Bearer (.+)$/i.exec(authorization);
  if (!match) return false;
  const supplied = Buffer.from(match[1]);
  const expected = Buffer.from(expectedSecret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

/** Internal Compose worker endpoint. Requires the shared CRON_SECRET bearer token. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  if (!authorized(request, secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const result = await processPendingOrderConfirmations({ limit: 5 });
  return NextResponse.json({ ok: true, ...result });
}
