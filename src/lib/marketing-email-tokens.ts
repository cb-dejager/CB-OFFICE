import { createHmac, timingSafeEqual } from "node:crypto";

export type MarketingAudience = "user" | "lead";
export type MarketingTopic = "tips" | "campaign";
export type EmailAction = "confirm" | "unsubscribe";
export type VerifiedEmailToken = { id: string; version: number };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function signingKey(): Buffer | null {
  const encoded = process.env.POSTAI_SETTINGS_ENCRYPTION_KEY?.trim();
  if (!encoded || !/^[a-f\d]{64}$/i.test(encoded)) return null;
  // Domain-separate email action tokens from the AES encryption key use.
  return createHmac("sha256", Buffer.from(encoded, "hex"))
    .update("postai:marketing-email-action:v1")
    .digest();
}

function signature(input: {
  audience: MarketingAudience;
  id: string;
  action: EmailAction;
  topic?: MarketingTopic;
  version: number;
}): Buffer | null {
  const key = signingKey();
  if (!key) return null;
  const topic = input.topic ?? "none";
  return createHmac("sha256", key)
    .update(`${input.action}:${input.audience}:${input.id}:${topic}:${input.version}`)
    .digest();
}

/** A signed, non-PII token; it contains only a random record ID, revision and scoped MAC. */
export function createMarketingEmailToken(input: {
  audience: MarketingAudience;
  id: string;
  action: EmailAction;
  topic?: MarketingTopic;
  version?: number;
}): string | null {
  const version = input.version ?? 0;
  if (!UUID_RE.test(input.id) || !Number.isSafeInteger(version) || version < 0 || version > 2_147_483_647) return null;
  const mac = signature({ ...input, version });
  return mac ? `${input.id}.${version}.${mac.toString("base64url")}` : null;
}

export function verifyMarketingEmailToken(
  token: string,
  scope: { audience: MarketingAudience; action: EmailAction; topic?: MarketingTopic; version?: number },
): VerifiedEmailToken | null {
  if (token.length > 140) return null;
  const match = /^([0-9a-f-]{36})\.(\d{1,10})\.([A-Za-z0-9_-]{43})$/i.exec(token);
  if (!match || !UUID_RE.test(match[1]!)) return null;
  const version = Number(match[2]);
  if (!Number.isSafeInteger(version) || version < 0 || version > 2_147_483_647) return null;
  if (scope.version !== undefined && scope.version !== version) return null;
  const expected = signature({ ...scope, id: match[1]!, version });
  if (!expected) return null;
  const supplied = Buffer.from(match[3]!, "base64url");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  return { id: match[1]!, version };
}
