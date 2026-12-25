import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticationOptions,
  findUserByEmail,
  issuePasskeyChallenge,
  listCredentials,
} from "@/lib/auth/passkey";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const optionsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255).optional(),
});

/**
 * POST /api/auth/passkey/login/options
 * - With no email: discoverable (resident-key) passkey login — zero fields needed.
 * - With an email: scoped allowCredentials for backwards compatibility.
 */
export async function POST(req: Request) {
  const limited = rateLimit(`passkey-login-opts:${clientIp(req)}`, 40, 60_000);
  if (!limited.allowed) return rateLimitedResponse(limited, "rate_limited");

  const rawBody = await req.json().catch(() => ({}));
  const parsed = optionsSchema.safeParse(rawBody && typeof rawBody === "object" ? rawBody : {});
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_input" }, { status: 422 });
  }

  const email = parsed.data.email;
  if (!email) {
    const { options, challenge } = await authenticationOptions(req);
    const res = NextResponse.json(
      { available: true, options },
      { headers: { "Cache-Control": "no-store" } },
    );
    (await issuePasskeyChallenge("login", challenge, "", req))(res);
    return res;
  }

  const user = await findUserByEmail(email);
  if (!user) return NextResponse.json({ available: false }, { headers: { "Cache-Control": "no-store" } });

  const credentials = await listCredentials(user.id);
  if (credentials.length === 0) {
    return NextResponse.json({ available: false }, { headers: { "Cache-Control": "no-store" } });
  }

  const { options, challenge } = await authenticationOptions(
    req,
    credentials.map((c) => c.id),
    credentials.map((c) => c.transports),
  );
  const res = NextResponse.json(
    { available: true, options },
    { headers: { "Cache-Control": "no-store" } },
  );
  (await issuePasskeyChallenge("login", challenge, user.email, req))(res);
  return res;
}
