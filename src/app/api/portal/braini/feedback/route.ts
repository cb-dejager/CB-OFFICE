import { z } from "zod";
import { parseBody } from "@/lib/api";
import { recordActivity } from "@/lib/audit";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { portalUser, privateJson } from "@/lib/portal/server";

export const dynamic = "force-dynamic";

const schema = z
  .object({
    intent: z.string().trim().min(1).max(40),
    topic: z.string().trim().max(60).optional(),
    rating: z.enum(["up", "down"]),
    locale: z.enum(["de", "nl"]).optional(),
  })
  .strict();

/**
 * POST /api/portal/braini/feedback — records tiny thumbs up/down feedback per
 * Braini intent/topic (no private question text is stored).
 */
export async function POST(req: Request) {
  const { user, error } = await portalUser(req);
  if (error) return error;

  const limit = rateLimit(`portal-braini-fb:${user.id}`, 120, 3_600_000);
  if (!limit.allowed) return rateLimitedResponse(limit, "too_many_requests");

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;

  void recordActivity({
    userId: user.id,
    action: "braini.feedback",
    ip: clientIp(req),
    detail: {
      intent: parsed.data.intent,
      topic: parsed.data.topic ?? parsed.data.intent,
      rating: parsed.data.rating,
      locale: parsed.data.locale ?? "de",
    },
  });

  return privateJson({ ok: true });
}
