import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { db } from "@/db";
import { users, webauthnCredentials } from "@/db/schema";
import { authCookieOptions, clearCookieOptions } from "@/lib/auth/cookies";

/**
 * Passkey (WebAuthn) helpers:
 * - RP/origin derived from forwarded/origin headers (works behind Traefik & proxies)
 * - HMAC-SHA256 signed, expiring HttpOnly challenge cookies (CHIPS-compatible via cookies.ts)
 * - Discoverable (passwordless, zero-email) login + single-step passkey registration
 */

export const PASSKEY_RP_NAME = "CollaBrains PostAI";
const CHALLENGE_COOKIE = "postai_pk_challenge";
const CHALLENGE_TTL_MS = 10 * 60 * 1000;

/**
 * Derives a stable signing secret for the short-lived WebAuthn challenge cookie.
 * Prefers a dedicated PASSKEY_CHALLENGE_SECRET, then POSTAI_SETTINGS_ENCRYPTION_KEY;
 * never uses a hardcoded literal.
 */
function challengeSecret(): Buffer {
  const dedicated = process.env.PASSKEY_CHALLENGE_SECRET?.trim();
  if (dedicated && dedicated.length >= 16) {
    return createHash("sha256").update(`postai:pk-challenge:${dedicated}`).digest();
  }
  const configured = process.env.POSTAI_SETTINGS_ENCRYPTION_KEY?.trim();
  if (configured && configured.length >= 16) {
    return createHash("sha256").update(`postai:pk-challenge:${configured}`).digest();
  }
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (dbUrl) {
    return createHash("sha256").update(`postai:pk-challenge:${dbUrl}`).digest();
  }
  return processFallbackSecret();
}

let cachedFallbackSecret: Buffer | null = null;
function processFallbackSecret(): Buffer {
  if (!cachedFallbackSecret) cachedFallbackSecret = randomBytes(32);
  return cachedFallbackSecret;
}

function signPayload(encoded: string): string {
  return createHmac("sha256", challengeSecret()).update(encoded).digest("base64url");
}

/**
 * The origin the browser actually used. Deriving it from `req.url` is not
 * reliable: the Next dev server reports its bind hostname (e.g. 0.0.0.0)
 * instead of the Host the browser sent, and WebAuthn rejects an rpID that is
 * not a suffix of the page origin — so prefer Origin, then X-Forwarded-Host / Host.
 */
export function passkeyOrigin(req: Request): string {
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const url = new URL(origin);
      if (url.protocol === "http:" || url.protocol === "https:") return url.origin;
    } catch {
      // fall through to forwarded/Host headers
    }
  }
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host");
  if (host) {
    const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const protocol =
      forwarded === "http" || forwarded === "https"
        ? forwarded
        : host.startsWith("localhost") || host.startsWith("127.")
          ? "http"
          : "https";
    return `${protocol}://${host}`;
  }
  return new URL(req.url).origin;
}

export function passkeyRpId(req: Request): string {
  return new URL(passkeyOrigin(req)).hostname;
}

export type ChallengePayload = {
  mode: "register" | "login";
  challenge: string;
  /** Empty string for discoverable (email-less) login. */
  email: string;
  /** Optional display name supplied during single-step passkey sign-up. */
  name?: string;
  /** Epoch milliseconds after which the challenge cookie is rejected. */
  exp: number;
};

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

export function encodeSignedChallenge(payload: Omit<ChallengePayload, "exp">, now = Date.now()): string {
  const full: ChallengePayload = { ...payload, exp: now + CHALLENGE_TTL_MS };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = signPayload(body);
  return `${body}.${sig}`;
}

export function decodeSignedChallenge(
  raw: string | undefined,
  mode: ChallengePayload["mode"],
  now = Date.now(),
): ChallengePayload | null {
  if (!raw) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0 || raw.indexOf(".", dot + 1) !== -1) return null;
  const body = raw.slice(0, dot);
  const providedSig = raw.slice(dot + 1);
  const expectedSig = signPayload(body);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  let parsed: ChallengePayload;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (
    parsed.mode !== mode ||
    typeof parsed.challenge !== "string" ||
    parsed.challenge.length === 0 ||
    typeof parsed.email !== "string" ||
    typeof parsed.exp !== "number" ||
    parsed.exp <= now ||
    (parsed.name !== undefined && typeof parsed.name !== "string")
  ) {
    return null;
  }
  return parsed;
}

/** Stores a signed challenge (and optional account context) until the verify call arrives. */
export async function issuePasskeyChallenge(
  mode: ChallengePayload["mode"],
  challenge: string,
  email: string,
  req: Request,
  name?: string,
): Promise<(res: Response) => void> {
  const value = encodeSignedChallenge({ mode, challenge, email, ...(name ? { name } : {}) });
  const options = await authCookieOptions(req, { maxAge: Math.floor(CHALLENGE_TTL_MS / 1000) });
  return (res) => {
    (res as CookieCapableResponse).cookies.set(CHALLENGE_COOKIE, value, options);
  };
}

/** Reads and verifies the signed challenge cookie; returns null on any mismatch or tampering. */
export function consumePasskeyChallenge(
  mode: ChallengePayload["mode"],
  req: Request,
): ChallengePayload | null {
  const raw = (
    req as Request & {
      cookies?: { get?: (name: string) => { value: string } | undefined };
    }
  ).cookies?.get?.(CHALLENGE_COOKIE)?.value;
  return decodeSignedChallenge(raw, mode);
}

export async function clearPasskeyChallenge(res: Response, req?: Request): Promise<void> {
  const options = await clearCookieOptions(req);
  (res as CookieCapableResponse).cookies.set(CHALLENGE_COOKIE, "", options);
}

export async function registrationOptions(
  req: Request,
  email: string,
  excludeCredentialIds: string[] = [],
  displayName = "",
): Promise<{ options: Awaited<ReturnType<typeof generateRegistrationOptions>>; challenge: string }> {
  const options = await generateRegistrationOptions({
    rpName: PASSKEY_RP_NAME,
    rpID: passkeyRpId(req),
    userName: email,
    userDisplayName: displayName,
    attestationType: "none",
    timeout: CHALLENGE_TTL_MS,
    authenticatorSelection: {
      residentKey: "required",
      requireResidentKey: true,
      userVerification: "required",
    },
    excludeCredentials: excludeCredentialIds.map((id) => ({ id })),
  });
  return { options, challenge: options.challenge };
}

/**
 * When `credentialIds` is empty, `allowCredentials` is omitted so the device
 * presents all discoverable (resident) passkeys for this RP — zero email input needed.
 */
export async function authenticationOptions(
  req: Request,
  credentialIds: string[] = [],
  transports: (string | null)[] = [],
): Promise<{ options: Awaited<ReturnType<typeof generateAuthenticationOptions>>; challenge: string }> {
  const allowed =
    credentialIds.length > 0
      ? credentialIds.map((id, index) => {
          const supported = transports[index]
            ?.split(",")
            .map((value) => value.trim())
            .filter((value) =>
              ["usb", "nfc", "ble", "internal", "hybrid", "smart-card"].includes(value),
            );
          return { id, transports: supported?.length ? supported : undefined };
        })
      : undefined;

  const options = await generateAuthenticationOptions({
    rpID: passkeyRpId(req),
    timeout: CHALLENGE_TTL_MS,
    allowCredentials: allowed,
    userVerification: "required",
  });
  return { options, challenge: options.challenge };
}

export async function verifyRegistration(
  req: Request,
  expectedChallenge: string,
  response: RegistrationResponseJSON,
): Promise<{
  credentialId: string;
  publicKey: string;
  counter: number;
  transports: string | null;
}> {
  const result = await verifyRegistrationResponse({
    response,
    expectedChallenge,
    expectedOrigin: passkeyOrigin(req),
    expectedRPID: passkeyRpId(req),
    requireUserVerification: true,
  });
  if (!result.verified || !result.registrationInfo) {
    throw new Error("passkey registration verification failed");
  }
  const { credential } = result.registrationInfo;
  return {
    credentialId: credential.id,
    publicKey: Buffer.from(credential.publicKey).toString("base64url"),
    counter: credential.counter,
    transports:
      response.response.transports?.join(",") ??
      credential.transports?.join(",") ??
      null,
  };
}

export async function verifyAuthentication(
  req: Request,
  expectedChallenge: string,
  response: AuthenticationResponseJSON,
  stored: { publicKey: string; counter: number; transports: string | null },
): Promise<{ newCounter: number }> {
  const result = await verifyAuthenticationResponse({
    response,
    expectedChallenge,
    expectedOrigin: passkeyOrigin(req),
    expectedRPID: passkeyRpId(req),
    requireUserVerification: true,
    credential: {
      id: response.id,
      publicKey: new Uint8Array(Buffer.from(stored.publicKey, "base64url")),
      counter: stored.counter,
      transports: stored.transports ? stored.transports.split(",") : undefined,
    },
  });
  if (!result.verified) throw new Error("passkey login verification failed");
  return { newCounter: result.authenticationInfo.newCounter };
}

export async function listCredentials(userId: string) {
  return db
    .select({
      id: webauthnCredentials.id,
      transports: webauthnCredentials.transports,
      counter: webauthnCredentials.counter,
      publicKey: webauthnCredentials.publicKey,
    })
    .from(webauthnCredentials)
    .where(eq(webauthnCredentials.userId, userId));
}

export async function findCredentialWithUser(credentialId: string) {
  const [row] = await db
    .select({
      id: webauthnCredentials.id,
      publicKey: webauthnCredentials.publicKey,
      counter: webauthnCredentials.counter,
      transports: webauthnCredentials.transports,
      userId: users.id,
      userName: users.name,
      userEmail: users.email,
      userPlan: users.plan,
    })
    .from(webauthnCredentials)
    .innerJoin(users, eq(users.id, webauthnCredentials.userId))
    .where(eq(webauthnCredentials.id, credentialId))
    .limit(1);
  return row ?? null;
}

export async function updateCredentialCounter(
  credentialId: string,
  counter: number,
): Promise<void> {
  await db
    .update(webauthnCredentials)
    .set({ counter })
    .where(eq(webauthnCredentials.id, credentialId));
}

/** Random unusable password for accounts created through the passkey flow. */
export function placeholderPasswordHashInput(): string {
  return randomBytes(32).toString("hex");
}

export async function findUserByEmail(email: string) {
  const [row] = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return row ?? null;
}
