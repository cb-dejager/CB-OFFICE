import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { activityLog } from "@/db/schema";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const supportSchema = z.object({
  email: z.string().trim().email().max(180),
  topic: z.enum(["shipping", "layout", "voucher", "billing", "rdw", "account", "other"]).default("shipping"),
  orderRef: z.string().trim().max(80).optional().default(""),
  message: z.string().trim().min(10).max(2000),
  locale: z.enum(["de", "nl", "en"]).optional().default("de"),
  website: z.string().optional().default(""), // honeypot
});

export async function POST(req: Request) {
  const ip = clientIp(req);
  const limit = rateLimit(`support:${ip}`, 12, 60 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const parsed = supportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "invalid_input" }, { status: 400 });
  }
  // Silent honeypot success for bots
  if (parsed.data.website.trim() !== "") {
    return NextResponse.json({ ok: true, ticketId: "SUP-OK" });
  }

  const ticketId = `SUP-${randomUUID().slice(0, 8).toUpperCase()}`;
  await db.insert(activityLog).values({
    action: "support.inquiry",
    ip: ip.slice(0, 64),
    detail: {
      ticketId,
      email: parsed.data.email,
      topic: parsed.data.topic,
      orderRef: parsed.data.orderRef || null,
      message: parsed.data.message,
      locale: parsed.data.locale,
    },
  });

  return NextResponse.json({ ok: true, ticketId }, { headers: { "Cache-Control": "no-store" } });
}
