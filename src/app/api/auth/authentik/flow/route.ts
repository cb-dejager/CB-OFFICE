import { NextResponse } from "next/server";
import {
  applyAuthentikCookies,
  getAuthentikConfig,
  proxyAuthentikFlow,
} from "@/lib/auth/authentik";
import { clientIp, rateLimit, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function resolveKind(req: Request): "login" | "enrollment" | null {
  const flow = new URL(req.url).searchParams.get("flow") ?? "login";
  if (flow === "login" || flow === "enrollment") return flow;
  return null;
}

/**
 * GET /api/auth/authentik/flow — fetches the initial Authentik flow challenge
 * via our same-origin BFF proxy (no CORS, no exposed secrets).
 */
export async function GET(req: Request) {
  const config = getAuthentikConfig();
  if (!config) {
    return NextResponse.json({ error: "authentik_not_configured" }, { status: 503 });
  }
  const kind = resolveKind(req);
  if (!kind) {
    return NextResponse.json({ error: "invalid_flow" }, { status: 400 });
  }

  const limited = rateLimit(`ak-flow-get:${clientIp(req)}`, 60, 60_000);
  if (!limited.allowed) return rateLimitedResponse(limited, "rate_limited");

  try {
    const upstream = await proxyAuthentikFlow(config, req, kind, "GET");
    const res = NextResponse.json(upstream.json, {
      status: upstream.status,
      headers: {
        "Cache-Control": "no-store",
        ...(upstream.retryAfter ? { "Retry-After": upstream.retryAfter } : {}),
      },
    });
    await applyAuthentikCookies(res, req, upstream.headers);
    return res;
  } catch {
    return NextResponse.json({ error: "authentik_unreachable" }, { status: 502 });
  }
}

const ALLOWED_FLOW_KEYS = new Set([
  "component",
  "uid_field",
  "password",
  "password_repeat",
  "remember_me",
  "code",
  "token",
  "selected_challenge",
  "webauthn",
  "response",
  "name",
  "email",
  "username",
]);
const MAX_FLOW_BODY_BYTES = 32_768;

function sanitizeFlowBody(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_FLOW_KEYS.has(key)) return null;
    if (key === "component" || key === "uid_field" || key === "password" || key === "password_repeat" || key === "code" || key === "token" || key === "webauthn" || key === "name" || key === "email" || key === "username") {
      if (typeof value !== "string" && typeof value !== "number" && value !== null && value !== undefined) return null;
    } else if (key === "remember_me") {
      if (typeof value !== "boolean") return null;
    } else if (value !== null && typeof value !== "object") {
      return null;
    }
    out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * POST /api/auth/authentik/flow — submits one stage response to the configured
 * Authentik authentication or enrollment flow.
 */
export async function POST(req: Request) {
  const config = getAuthentikConfig();
  if (!config) {
    return NextResponse.json({ error: "authentik_not_configured" }, { status: 503 });
  }
  const kind = resolveKind(req);
  if (!kind) {
    return NextResponse.json({ error: "invalid_flow" }, { status: 400 });
  }

  const limited = rateLimit(`ak-flow-post:${clientIp(req)}`, 40, 60_000);
  if (!limited.allowed) return rateLimitedResponse(limited, "rate_limited");

  const rawText = await req.text().catch(() => "");
  if (!rawText || rawText.length > MAX_FLOW_BODY_BYTES) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }
  const body = sanitizeFlowBody(parsed);
  if (!body) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  try {
    const upstream = await proxyAuthentikFlow(config, req, kind, "POST", body);
    const res = NextResponse.json(upstream.json, {
      status: upstream.status,
      headers: {
        "Cache-Control": "no-store",
        ...(upstream.retryAfter ? { "Retry-After": upstream.retryAfter } : {}),
      },
    });
    await applyAuthentikCookies(res, req, upstream.headers);
    return res;
  } catch {
    return NextResponse.json({ error: "authentik_unreachable" }, { status: 502 });
  }
}
