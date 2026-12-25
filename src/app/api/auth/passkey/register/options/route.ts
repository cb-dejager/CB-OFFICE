import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import {
  findUserByEmail,
  issuePasskeyChallenge,
  listCredentials,
  registrationOptions,
} from "@/lib/auth/passkey";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const optionsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255).optional(),
  name: z.string().trim().min(1).max(120).optional(),
});

/**
 * POST /api/auth/passkey/register/options — WebAuthn creation options either
 * for signing up (unknown e-mail, no session) or for adding a passkey to the
 * signed-in account.
 */
export async function POST(req: Request) {
  const limited = rateLimit(`passkey-reg-opts:${clientIp(req)}`, 30, 60_000);
  if (!limited.allowed) return rateLimitedResponse(limited, "rate_limited");

  const parsed = await parseBody(req, optionsSchema);
  if (!parsed.ok) return parsed.response;

  const sessionUser = await getCurrentUser();

  if (sessionUser) {
    const credentials = await listCredentials(sessionUser.id);
    const { options, challenge } = await registrationOptions(
      req,
      sessionUser.email,
      credentials.map((c) => c.id),
      sessionUser.name,
    );
    const res = NextResponse.json(
      { options, mode: "add" as const },
      { headers: { "Cache-Control": "no-store" } },
    );
    (await issuePasskeyChallenge("register", challenge, sessionUser.email, req))(res);
    return res;
  }

  const email = parsed.data.email;
  if (!email) return apiError("invalid_input", 422);
  const existing = await findUserByEmail(email);
  if (existing) return apiError("email_taken", 409);

  const name = parsed.data.name?.trim() || undefined;
  const { options, challenge } = await registrationOptions(req, email, [], name ?? "");
  const res = NextResponse.json(
    { options, mode: "signup" as const },
    { headers: { "Cache-Control": "no-store" } },
  );
  (await issuePasskeyChallenge("register", challenge, email, req, name))(res);
  return res;
}
