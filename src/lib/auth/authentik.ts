import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authCookieOptions, clearCookieOptions } from "@/lib/auth/cookies";
import { hashPassword } from "@/lib/auth/password";

/**
 * Server-side Authentik Flow Executor BFF helpers.
 *
 * The browser talks only to same-origin `/api/auth/authentik/*` routes. This
 * module proxies ONLY to the configured `AUTHENTIK_URL` origin with strictly
 * allowlisted flow slugs, bridges Authentik's session/CSRF cookies as HttpOnly
 * first-party cookies, verifies `/api/v3/core/users/me/` server-side, and maps
 * the verified identity onto a CB-OFFICE PostgreSQL user + optional admin session.
 */

export const AK_SESSION_COOKIE = "postai_ak_session";
export const AK_CSRF_COOKIE = "postai_ak_csrf";
const REQUEST_TIMEOUT_MS = 12_000;
const AK_COOKIE_MAX_AGE = 60 * 60; // 1 hour during auth / short bridge lifetime

export interface AuthentikServerConfig {
  baseUrl: string;
  origin: string;
  flowSlug: string;
  enrollmentFlowSlug: string | null;
  invalidationFlowSlug: string;
  adminGroup: string | null;
}

export interface AuthentikProfile {
  pk: number | string | null;
  username: string;
  email: string;
  name: string;
  groups: string[];
  isSuperuser: boolean;
}

export function normalizeAuthentikBaseUrl(raw: string | undefined): { baseUrl: string; origin: string } | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const baseUrl = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
    return { baseUrl, origin: parsed.origin };
  } catch {
    return null;
  }
}

export function sanitizeFlowSlug(raw: string | undefined, fallback: string): string {
  const cleaned = raw?.trim() ?? "";
  return /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,120}$/.test(cleaned) ? cleaned : fallback;
}

export function getAuthentikConfig(): AuthentikServerConfig | null {
  const normalized = normalizeAuthentikBaseUrl(process.env.AUTHENTIK_URL);
  if (!normalized) return null;
  const enrollmentRaw = process.env.AUTHENTIK_ENROLLMENT_FLOW_SLUG?.trim();
  const enrollmentFlowSlug =
    enrollmentRaw && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,120}$/.test(enrollmentRaw)
      ? enrollmentRaw
      : null;
  const adminGroup = process.env.AUTHENTIK_ADMIN_GROUP?.trim() || null;

  return {
    baseUrl: normalized.baseUrl,
    origin: normalized.origin,
    flowSlug: sanitizeFlowSlug(process.env.AUTHENTIK_FLOW_SLUG, "default-authentication-flow"),
    enrollmentFlowSlug,
    invalidationFlowSlug: sanitizeFlowSlug(
      process.env.AUTHENTIK_INVALIDATION_FLOW_SLUG,
      "default-invalidation-flow",
    ),
    adminGroup,
  };
}

export function isAuthentikConfigured(): boolean {
  return getAuthentikConfig() !== null;
}

/** Resolves only allowlisted flow kinds to configured slugs (prevents SSRF/path injection). */
export function resolveAuthentikFlowSlug(
  config: AuthentikServerConfig,
  kind: "login" | "enrollment" | "invalidation",
): string | null {
  if (kind === "login") return config.flowSlug;
  if (kind === "invalidation") return config.invalidationFlowSlug;
  return config.enrollmentFlowSlug;
}

export function readRequestCookie(req: Request, name: string): string {
  const header = req.headers.get("cookie");
  if (!header) return "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return "";
}

/** Extracts Authentik's `authentik_session` and `authentik_csrf` values from upstream `Set-Cookie`. */
export function extractAuthentikCookies(headers: Headers): {
  session?: string;
  csrf?: string;
} {
  const setCookies =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : (() => {
          const single = headers.get("set-cookie");
          return single ? [single] : [];
        })();

  const result: { session?: string; csrf?: string } = {};
  for (const entry of setCookies) {
    const pair = entry.split(";", 1)[0]?.trim() ?? "";
    const eqIdx = pair.indexOf("=");
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    const value = pair.slice(eqIdx + 1).trim();
    if (name === "authentik_session") result.session = value;
    else if (name === "authentik_csrf") result.csrf = value;
  }
  return result;
}

type CookieCapableResponse = Response & {
  cookies: {
    set: (
      name: string,
      value: string,
      opts: {
        httpOnly: true;
        sameSite: "lax" | "none";
        secure: boolean;
        partitioned?: boolean;
        path: "/";
        maxAge?: number;
        expires?: Date;
      },
    ) => void;
  };
};

export async function applyAuthentikCookies(
  res: Response,
  req: Request,
  upstreamHeaders: Headers,
): Promise<void> {
  const extracted = extractAuthentikCookies(upstreamHeaders);
  const cookies = (res as CookieCapableResponse).cookies;
  if (!cookies) return;

  if (extracted.session !== undefined) {
    const opts = extracted.session
      ? await authCookieOptions(req, { maxAge: AK_COOKIE_MAX_AGE })
      : await clearCookieOptions(req);
    cookies.set(AK_SESSION_COOKIE, extracted.session, opts);
  }
  if (extracted.csrf !== undefined) {
    const opts = extracted.csrf
      ? await authCookieOptions(req, { maxAge: AK_COOKIE_MAX_AGE })
      : await clearCookieOptions(req);
    cookies.set(AK_CSRF_COOKIE, extracted.csrf, opts);
  }
}

export async function clearAuthentikBridgeCookies(res: Response, req: Request): Promise<void> {
  const cookies = (res as CookieCapableResponse).cookies;
  if (!cookies) return;
  const opts = await clearCookieOptions(req);
  cookies.set(AK_SESSION_COOKIE, "", opts);
  cookies.set(AK_CSRF_COOKIE, "", opts);
}

function buildUpstreamHeaders(config: AuthentikServerConfig, req: Request, hasBody: boolean): Headers {
  const headers = new Headers({
    Accept: "application/json",
    Referer: `${config.baseUrl}/`,
    Origin: config.origin,
  });
  if (hasBody) headers.set("Content-Type", "application/json");

  const session = readRequestCookie(req, AK_SESSION_COOKIE);
  const csrf = readRequestCookie(req, AK_CSRF_COOKIE);
  const jar: string[] = [];
  if (session) jar.push(`authentik_session=${session}`);
  if (csrf) {
    jar.push(`authentik_csrf=${csrf}`);
    headers.set("X-Authentik-CSRF", csrf);
    headers.set("X-CSRFToken", csrf);
  }
  if (jar.length) headers.set("Cookie", jar.join("; "));
  return headers;
}

export async function proxyAuthentikFlow(
  config: AuthentikServerConfig,
  req: Request,
  kind: "login" | "enrollment" | "invalidation",
  method: "GET" | "POST",
  body?: unknown,
  query?: string,
): Promise<{ status: number; json: Record<string, unknown>; headers: Headers; retryAfter?: string | null }> {
  const slug = resolveAuthentikFlowSlug(config, kind);
  if (!slug) {
    return {
      status: 404,
      json: { detail: "flow_not_configured" },
      headers: new Headers(),
    };
  }
  const safeQuery = query && query.startsWith("next=") && !query.includes("://") ? `?query=${encodeURIComponent(query)}` : "";
  const url = `${config.baseUrl}/api/v3/flows/executor/${encodeURIComponent(slug)}/${safeQuery}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method,
      headers: buildUpstreamHeaders(config, req, method === "POST" && body !== undefined),
      body: method === "POST" && body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal,
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = { rawStatus: res.status };
    }
    return {
      status: res.status,
      json,
      headers: res.headers,
      retryAfter: res.headers.get("retry-after"),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAuthentikCurrentUser(
  config: AuthentikServerConfig,
  req: Request,
): Promise<AuthentikProfile | null> {
  const session = readRequestCookie(req, AK_SESSION_COOKIE);
  if (!session) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(`${config.baseUrl}/api/v3/core/users/me/`, {
      method: "GET",
      headers: buildUpstreamHeaders(config, req, false),
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as Record<string, unknown>;
    const rawUser = (body.user ?? body) as Record<string, unknown>;
    const username = typeof rawUser.username === "string" ? rawUser.username.trim() : "";
    const emailRaw = typeof rawUser.email === "string" ? rawUser.email.trim().toLowerCase() : "";
    const email = emailRaw || (username.includes("@") ? username.toLowerCase() : "");
    if (!email || email === "demo@postai.app") return null;

    const groupsRaw = Array.isArray(rawUser.groups_obj)
      ? rawUser.groups_obj
      : Array.isArray(rawUser.groups)
        ? rawUser.groups
        : [];
    const groups = groupsRaw
      .map((item) => {
        if (typeof item === "string") return item.trim();
        if (item && typeof item === "object" && "name" in item && typeof (item as { name?: unknown }).name === "string") {
          return (item as { name: string }).name.trim();
        }
        return "";
      })
      .filter(Boolean);

    const name =
      (typeof rawUser.name === "string" && rawUser.name.trim()) ||
      username ||
      email.split("@")[0] ||
      "CollaBrains User";

    return {
      pk: typeof rawUser.pk === "number" || typeof rawUser.pk === "string" ? rawUser.pk : null,
      username: username || email,
      email,
      name: name.slice(0, 120),
      groups,
      isSuperuser: rawUser.is_superuser === true,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Fail-closed admin check: requires an explicitly configured `AUTHENTIK_ADMIN_GROUP`. */
export function isAuthentikAdmin(config: AuthentikServerConfig, profile: AuthentikProfile): boolean {
  if (!config.adminGroup) return false;
  const target = config.adminGroup.toLowerCase();
  return profile.groups.some((group) => group.toLowerCase() === target);
}

/** Maps a server-verified Authentik identity onto a local CB-OFFICE user record. */
export async function upsertAuthentikUser(profile: AuthentikProfile): Promise<{
  id: string;
  name: string;
  email: string;
  plan: "free" | "pro";
  created: boolean;
}> {
  const email = profile.email.trim().toLowerCase();
  const [existing] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      plan: users.plan,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing) {
    if (!existing.name && profile.name) {
      await db.update(users).set({ name: profile.name }).where(eq(users.id, existing.id));
    }
    return {
      id: existing.id,
      name: existing.name || profile.name,
      email: existing.email,
      plan: existing.plan === "pro" ? "pro" : "free",
      created: false,
    };
  }

  const [created] = await db
    .insert(users)
    .values({
      email,
      name: profile.name.slice(0, 120),
      passwordHash: await hashPassword(randomBytes(32).toString("hex")),
    })
    .onConflictDoNothing({ target: users.email })
    .returning({
      id: users.id,
      name: users.name,
      email: users.email,
      plan: users.plan,
    });

  if (created) {
    return {
      id: created.id,
      name: created.name,
      email: created.email,
      plan: created.plan === "pro" ? "pro" : "free",
      created: true,
    };
  }

  const [raced] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      plan: users.plan,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (!raced) throw new Error("could not upsert authentik user");
  return {
    id: raced.id,
    name: raced.name,
    email: raced.email,
    plan: raced.plan === "pro" ? "pro" : "free",
    created: false,
  };
}

/** Best-effort invalidation of the bridged Authentik IdP session on logout. */
export async function invalidateAuthentikSession(req: Request): Promise<void> {
  const config = getAuthentikConfig();
  if (!config || !readRequestCookie(req, AK_SESSION_COOKIE)) return;
  try {
    const first = await proxyAuthentikFlow(config, req, "invalidation", "GET");
    const component = typeof first.json.component === "string" ? first.json.component : "";
    if (component && component !== "xak-flow-redirect") {
      await proxyAuthentikFlow(config, req, "invalidation", "POST", { component });
    }
  } catch {
    // Never block local logout if Authentik is temporarily unreachable.
  }
}
