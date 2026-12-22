import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { saveMarketingLeadConsent } from "@/lib/marketing-consent";
import { apiError } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/guest-checkout";
import { buildPublicAppLink } from "@/lib/communication-email";
import { getResolvedSettings, isProviderRecentlyVerified } from "@/lib/system-settings";
import { isProduction } from "@/lib/provider-errors";
import { readBoundedJson } from "@/lib/postal/bounded-json";
import { guestKey, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { createMarketingEmailToken } from "@/lib/marketing-email-tokens";
import { emailLeadSubscribeSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "no-store" };

/** Explicit opt-in plus double confirmation. No marketing mail is sent before the token is confirmed. */
export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return apiError("invalid_origin", 403);
  const ipLimit = rateLimit(`marketing-subscribe:${guestKey(req)}`, 6, 60 * 60 * 1000);
  if (!ipLimit.allowed) return rateLimitedResponse(ipLimit, "rate_limited");

  const body = await readBoundedJson(req, 4096);
  if (!body.ok) return apiError("invalid_input", body.status);
  const parsed = emailLeadSubscribeSchema.safeParse(body.value);
  if (!parsed.success) return apiError("invalid_input", 422);
  if (parsed.data.honeypot?.trim()) return NextResponse.json({ ok: true }, { headers: privateHeaders });

  const settings = await getResolvedSettings();
  if (!settings.smtpHost || !settings.mailFrom || (isProduction() && !isProviderRecentlyVerified(settings.smtpVerifiedAt))) {
    return apiError("email_not_available", 503);
  }
  if (!buildPublicAppLink("/email/confirm")) return apiError("email_not_available", 503);

  const locale = parsed.data.locale;
  const email = parsed.data.email.trim().toLowerCase();
  const emailKey = createHash("sha256").update(email).digest("hex");
  const addressLimit = rateLimit(`marketing-email:${emailKey}`, 1, 15 * 60 * 1000);
  // Keep the same response for active subscribers, bots and throttled addresses.
  if (!addressLimit.allowed) return NextResponse.json({ ok: true }, { headers: privateHeaders });

  const idForKeyCheck = randomUUID();
  if (!createMarketingEmailToken({ audience: "lead", id: idForKeyCheck, action: "confirm", version: 1 })) {
    return apiError("email_not_available", 503);
  }

  await saveMarketingLeadConsent({
    email,
    locale,
    source: parsed.data.source,
    tipsEmailsEnabled: parsed.data.tipsEmailsEnabled,
    campaignEmailsEnabled: parsed.data.campaignEmailsEnabled,
  });

  return NextResponse.json({ ok: true }, { headers: privateHeaders });
}
