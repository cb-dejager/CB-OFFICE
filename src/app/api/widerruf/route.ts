import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { activityLog } from "@/db/schema";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const widerrufSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(180),
  orderRef: z.string().trim().max(80).optional().default(""),
  address: z.string().trim().min(4).max(300),
  reason: z.string().trim().max(1000).optional().default(""),
  locale: z.enum(["de", "nl", "en"]).optional().default("de"),
  website: z.string().optional().default(""), // honeypot
});

export async function POST(req: Request) {
  const ip = clientIp(req);
  const limit = rateLimit(`widerruf:${ip}`, 10, 60 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const parsed = widerrufSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "invalid_input" }, { status: 400 });
  }
  if (parsed.data.website.trim() !== "") {
    return NextResponse.json({ ok: true, reference: "IGNORED" });
  }

  const reference = `WID-${randomUUID().slice(0, 8).toUpperCase()}`;
  await db.insert(activityLog).values({
    action: "legal.widerruf",
    ip: ip.slice(0, 64),
    detail: {
      reference,
      name: parsed.data.name,
      email: parsed.data.email,
      orderRef: parsed.data.orderRef || null,
      address: parsed.data.address,
      reason: parsed.data.reason || null,
      locale: parsed.data.locale,
    },
  });

  return NextResponse.json({ ok: true, reference }, { headers: { "Cache-Control": "no-store" } });
}
