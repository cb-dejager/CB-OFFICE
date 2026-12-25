import { NextResponse } from "next/server";
import { z } from "zod";
import { parseBody } from "@/lib/api";
import { validateVoucherCode } from "@/lib/vouchers";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  code: z.string().trim().min(1).max(32),
  subtotalCents: z.number().int().min(0).max(500_000),
});

/**
 * POST /api/vouchers/validate — server-authoritative validation for
 * Gutscheincodes, referral codes, and Guthaben codes.
 */
export async function POST(req: Request) {
  const limited = rateLimit(`voucher:${clientIp(req)}`, 30, 60_000);
  if (!limited.allowed) return rateLimitedResponse(limited, "rate_limited");

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;

  const result = validateVoucherCode(parsed.data.code, parsed.data.subtotalCents);
  return NextResponse.json(result, {
    status: result.valid ? 200 : 400,
    headers: { "Cache-Control": "no-store" },
  });
}
