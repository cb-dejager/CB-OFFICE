import { NextResponse } from "next/server";
import { ensureDemoData } from "@/lib/seed";
import { db } from "@/db";
import { users } from "@/db/schema";
import { apiError, parseBody } from "@/lib/api";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { registerSchema } from "@/lib/validation";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { recordActivity } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** Generous for a shared household or office network, tight enough to stop scripts. */
const REGISTER_WINDOW_MS = 60 * 60 * 1000;
const MAX_REGISTRATIONS_PER_IP = 30;

export async function POST(req: Request) {
  const parsed = await parseBody(req, registerSchema);
  if (!parsed.ok) return parsed.response;

  // Each registration costs a password hash, a row and a welcome e-mail.
  const limit = rateLimit(`register:${clientIp(req)}`, MAX_REGISTRATIONS_PER_IP, REGISTER_WINDOW_MS);
  if (!limit.allowed) return rateLimitedResponse(limit);

  const name = parsed.data.name.trim();
  const email = parsed.data.email.trim().toLowerCase();
  if (email === "demo@postai.app") return apiError("email_taken", 409);

  await ensureDemoData();
  const [user] = await db
    .insert(users)
    .values({
      name,
      email,
      passwordHash: await hashPassword(parsed.data.password),
    })
    .onConflictDoNothing({ target: users.email })
    .returning({
      id: users.id,
      name: users.name,
      email: users.email,
      plan: users.plan,
    });
  if (!user) return apiError("email_taken", 409);

  const token = await createSession(user.id, req, { queueWelcomeEmail: true });
  void recordActivity({ userId: user.id, action: "auth.register", ip: clientIp(req) });

  return NextResponse.json(
    {
      ok: true,
      token,
      user: { id: user.id, name: user.name, email: user.email, plan: "free" },
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
