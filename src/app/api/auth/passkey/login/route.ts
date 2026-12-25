import { NextResponse } from "next/server";
import { z } from "zod";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { apiError, parseBody } from "@/lib/api";
import {
  clearPasskeyChallenge,
  consumePasskeyChallenge,
  findCredentialWithUser,
  updateCredentialCounter,
  verifyAuthentication,
} from "@/lib/auth/passkey";
import { createSession } from "@/lib/auth/session";
import { recordActivity } from "@/lib/audit";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { ensureDemoData } from "@/lib/seed";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255).optional(),
  response: z.custom<AuthenticationResponseJSON>(
    (value) =>
      typeof value === "object" &&
      value !== null &&
      typeof (value as AuthenticationResponseJSON).id === "string" &&
      typeof (value as AuthenticationResponseJSON).rawId === "string",
  ),
});

/**
 * POST /api/auth/passkey/login — verifies a signed WebAuthn assertion
 * (discoverable or email-scoped) and issues a session cookie.
 */
export async function POST(req: Request) {
  const limited = rateLimit(`passkey-login:${clientIp(req)}`, 30, 60_000);
  if (!limited.allowed) return rateLimitedResponse(limited, "rate_limited");

  const parsed = await parseBody(req, loginSchema);
  if (!parsed.ok) return parsed.response;

  const challenge = consumePasskeyChallenge("login", req);
  if (!challenge) return apiError("passkey_challenge_expired", 400);

  await ensureDemoData();
  const record = await findCredentialWithUser(parsed.data.response.id);
  if (!record) return apiError("unauthorized", 401);

  // If the challenge was scoped to a specific e-mail address, enforce it.
  if (challenge.email && challenge.email !== record.userEmail.toLowerCase()) {
    return apiError("unauthorized", 401);
  }

  let verified: Awaited<ReturnType<typeof verifyAuthentication>>;
  try {
    verified = await verifyAuthentication(req, challenge.challenge, parsed.data.response, {
      publicKey: record.publicKey,
      counter: record.counter,
      transports: record.transports,
    });
  } catch {
    return apiError("passkey_verification_failed", 400);
  }

  await updateCredentialCounter(record.id, verified.newCounter);
  const token = await createSession(record.userId, req);
  void recordActivity({ userId: record.userId, action: "auth.passkey_login", ip: clientIp(req) });

  const res = NextResponse.json(
    {
      ok: true,
      token,
      user: {
        id: record.userId,
        name: record.userName,
        email: record.userEmail,
        plan: record.userPlan === "pro" ? "pro" : "free",
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
  await clearPasskeyChallenge(res, req);
  return res;
}
