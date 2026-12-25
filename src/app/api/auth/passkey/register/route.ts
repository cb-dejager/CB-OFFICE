import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { db } from "@/db";
import { users, webauthnCredentials } from "@/db/schema";
import { apiError, parseBody } from "@/lib/api";
import { hashPassword } from "@/lib/auth/password";
import {
  clearPasskeyChallenge,
  consumePasskeyChallenge,
  findUserByEmail,
  verifyRegistration,
} from "@/lib/auth/passkey";
import { createSession, getCurrentUser } from "@/lib/auth/session";
import { recordActivity } from "@/lib/audit";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { ensureDemoData } from "@/lib/seed";

export const dynamic = "force-dynamic";

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255).optional(),
  response: z.custom<RegistrationResponseJSON>(
    (value) =>
      typeof value === "object" &&
      value !== null &&
      typeof (value as RegistrationResponseJSON).id === "string" &&
      typeof (value as RegistrationResponseJSON).rawId === "string",
  ),
});

/**
 * POST /api/auth/passkey/register — verifies the attestation, then either
 * attaches the credential to the signed-in account or creates a brand-new
 * account (passkey-only sign-up) and issues a session.
 */
export async function POST(req: Request) {
  const limited = rateLimit(`passkey-reg:${clientIp(req)}`, 20, 60_000);
  if (!limited.allowed) return rateLimitedResponse(limited, "rate_limited");

  const parsed = await parseBody(req, registerSchema);
  if (!parsed.ok) return parsed.response;

  const challenge = consumePasskeyChallenge("register", req);
  if (!challenge) return apiError("passkey_challenge_expired", 400);

  let verified: Awaited<ReturnType<typeof verifyRegistration>>;
  try {
    verified = await verifyRegistration(req, challenge.challenge, parsed.data.response);
  } catch {
    return apiError("passkey_verification_failed", 400);
  }

  const sessionUser = await getCurrentUser();
  if (sessionUser) {
    await db
      .insert(webauthnCredentials)
      .values({
        id: verified.credentialId,
        userId: sessionUser.id,
        publicKey: verified.publicKey,
        counter: verified.counter,
        transports: verified.transports,
      })
      .onConflictDoNothing();
    const res = NextResponse.json(
      { ok: true, mode: "add" as const },
      { headers: { "Cache-Control": "no-store" } },
    );
    await clearPasskeyChallenge(res, req);
    return res;
  }

  // Sign-up flow: the signed challenge cookie is the source of truth for email & name.
  const email = challenge.email;
  if (parsed.data.email && parsed.data.email !== email) {
    return apiError("passkey_challenge_mismatch", 400);
  }
  const existing = await findUserByEmail(email);
  if (existing) return apiError("email_taken", 409);

  await ensureDemoData();
  const displayName = challenge.name?.trim() || email.split("@")[0] || "PostAI";

  try {
    const [created] = await db
      .insert(users)
      .values({
        email,
        name: displayName,
        passwordHash: await hashPassword(randomBytes(32).toString("hex")),
      })
      .returning({ id: users.id, name: users.name, email: users.email });
    if (!created) return apiError("email_taken", 409);

    await db.insert(webauthnCredentials).values({
      id: verified.credentialId,
      userId: created.id,
      publicKey: verified.publicKey,
      counter: verified.counter,
      transports: verified.transports,
    });

    const token = await createSession(created.id, req, { queueWelcomeEmail: true });
    void recordActivity({ userId: created.id, action: "auth.passkey_register", ip: clientIp(req) });
    const res = NextResponse.json(
      {
        ok: true,
        mode: "signup" as const,
        needsName: !challenge.name,
        token,
        user: { id: created.id, name: created.name, email: created.email, plan: "free" },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
    await clearPasskeyChallenge(res, req);
    return res;
  } catch {
    // Concurrent sign-up won the unique e-mail race.
    return apiError("email_taken", 409);
  }
}
