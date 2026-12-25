import { NextResponse } from "next/server";
import { recordActivity } from "@/lib/audit";
import { createAdminSession } from "@/lib/auth/admin";
import {
  fetchAuthentikCurrentUser,
  getAuthentikConfig,
  isAuthentikAdmin,
  upsertAuthentikUser,
} from "@/lib/auth/authentik";
import { createSession } from "@/lib/auth/session";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { ensureDemoData } from "@/lib/seed";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/authentik/complete — verifies the active Authentik session
 * directly against `${AUTHENTIK_URL}/api/v3/core/users/me/`, upserts the local
 * CB-OFFICE user, and issues real CB-OFFICE user (and optional admin) sessions.
 */
export async function POST(req: Request) {
  const config = getAuthentikConfig();
  if (!config) {
    return NextResponse.json({ error: "authentik_not_configured" }, { status: 503 });
  }

  const limited = rateLimit(`ak-complete:${clientIp(req)}`, 30, 60_000);
  if (!limited.allowed) return rateLimitedResponse(limited, "rate_limited");

  const profile = await fetchAuthentikCurrentUser(config, req);
  if (!profile) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  await ensureDemoData();
  const user = await upsertAuthentikUser(profile);
  const token = await createSession(user.id, req, { queueWelcomeEmail: user.created });

  let isAdmin = false;
  let adminSessionToken: string | undefined;
  if (isAuthentikAdmin(config, profile)) {
    try {
      adminSessionToken = await createAdminSession(req);
      isAdmin = true;
    } catch {
      // Admin session secret unavailable; customer session remains valid.
    }
  }

  void recordActivity({
    userId: user.id,
    action: isAdmin ? "auth.authentik_admin_login" : "auth.authentik_login",
    ip: clientIp(req),
  });

  return NextResponse.json(
    {
      ok: true,
      token,
      isAdmin,
      ...(adminSessionToken ? { adminToken: adminSessionToken } : {}),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        plan: user.plan,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
