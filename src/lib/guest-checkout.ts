import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { guestOrderSessions } from "@/db/schema";
import { authCookieOptions } from "@/lib/auth/cookies";
import { getCurrentUser } from "@/lib/auth/session";
import { decryptStoredSecret, encryptStoredSecret } from "@/lib/secure-settings";
import type { Country, SenderInfo } from "@/lib/types";

export const GUEST_CHECKOUT_COOKIE = "postai_guest_checkout";
export const GUEST_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
export const GUEST_ORDER_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const noControls = (value: string) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
const safeField = (max: number) => z.string().max(max).refine(noControls);

export const guestDraftDataSchema = z.object({
  sender: z.object({
    name: safeField(120),
    street: safeField(200),
    postalCode: safeField(20),
    city: safeField(120),
    country: z.enum(["NL", "DE"]),
    email: safeField(254),
    phone: safeField(40),
  }).strict(),
  recipient: z.object({
    name: safeField(200),
    line1: safeField(200),
    line2: safeField(200),
    country: z.enum(["NL", "DE"]),
  }).strict(),
  review: z.object({
    revision: z.number().int().positive(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    reviewedAt: z.string().datetime(),
  }).strict().nullable(),
}).strict();

export type GuestDraftData = z.infer<typeof guestDraftDataSchema>;
export type GuestSessionRow = typeof guestOrderSessions.$inferSelect;
export type GuestSessionAccess = { session: GuestSessionRow; token: string };

export function emptyGuestDraftData(): GuestDraftData {
  return {
    sender: { name: "", street: "", postalCode: "", city: "", country: "DE", email: "", phone: "" },
    recipient: { name: "", line1: "", line2: "", country: "DE" },
    review: null,
  };
}

export function guestDraftDataForClient(data: GuestDraftData) {
  return {
    sender: data.sender,
    recipient: data.recipient,
    reviewedAt: data.review?.reviewedAt ?? null,
    reviewedRevision: data.review?.revision ?? null,
    reviewedSha256: data.review?.sha256 ?? null,
  };
}

export function encodeGuestDraftData(data: GuestDraftData): string {
  return encryptStoredSecret(JSON.stringify(data));
}

export function decodeGuestDraftData(encryptedData: string): GuestDraftData {
  if (!encryptedData.startsWith("enc:v1:")) throw new Error("Guest draft envelope is missing");
  const plaintext = decryptStoredSecret(encryptedData);
  if (!plaintext) throw new Error("Guest draft payload is empty");
  let parsed: unknown;
  try { parsed = JSON.parse(plaintext); }
  catch { throw new Error("Guest draft payload is malformed"); }
  const result = guestDraftDataSchema.safeParse(parsed);
  if (!result.success) throw new Error("Guest draft payload is invalid");
  return result.data;
}

export function hashGuestToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Cookie value is a 256-bit bearer secret; only its hash is persisted. */
export async function readGuestSession(allowClaimed = false): Promise<GuestSessionAccess | null> {
  const token = (await cookies()).get(GUEST_CHECKOUT_COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [session] = await db.select().from(guestOrderSessions).where(and(
    eq(guestOrderSessions.tokenHash, hashGuestToken(token)),
    gt(guestOrderSessions.expiresAt, new Date()),
  )).limit(1);
  if (!session) return null;
  if (session.claimedByUserId && !allowClaimed) {
    const user = await getCurrentUser();
    if (user?.id !== session.claimedByUserId) return null;
  }
  return { session, token };
}

export async function createOrReadGuestSession(req: Request): Promise<GuestSessionAccess & { created: boolean }> {
  const current = await readGuestSession();
  if (current && !current.session.claimedByUserId) return { ...current, created: false };

  // Expired temporary sessions are purged opportunistically. Orders keep their
  // session row for ownership and reconciliation, so they are never cascaded.
  await db.execute(sql`DELETE FROM guest_order_sessions AS guest
    WHERE guest.expires_at < ${new Date()}
      AND NOT EXISTS (SELECT 1 FROM orders WHERE orders.guest_session_id = guest.id)`);

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + GUEST_DRAFT_TTL_MS);
  const [session] = await db.insert(guestOrderSessions).values({ tokenHash: hashGuestToken(token), expiresAt }).returning();
  if (!session) throw new Error("Could not create guest session");
  return { session, token, created: true };
}

export async function setGuestSessionCookie(
  response: NextResponse,
  req: Request,
  token: string,
  expiresAt: Date,
): Promise<void> {
  response.cookies.set(GUEST_CHECKOUT_COOKIE, token, await authCookieOptions(req, { expires: expiresAt }));
}

export function isSameOriginMutation(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const url = new URL(origin);
    const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0]!.trim().toLowerCase();
    const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    const protocol = forwardedProto ? `${forwardedProto}:` : new URL(req.url).protocol;
    return url.origin === `${protocol}//${host}`.toLowerCase();
  } catch {
    return false;
  }
}

export function requiredGuestCheckoutData(data: GuestDraftData): { sender: SenderInfo; recipient: { name: string; line1: string; line2: string; country: Country } } | null {
  const sender = data.sender;
  const recipient = data.recipient;
  if (!sender.name.trim() || !sender.street.trim() || !sender.postalCode.trim() || !sender.city.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender.email.trim()) ||
      !recipient.name.trim() || !recipient.line1.trim() || !recipient.line2.trim()) return null;
  return {
    sender: { ...sender, name: sender.name.trim(), street: sender.street.trim(), postalCode: sender.postalCode.trim(), city: sender.city.trim(), email: sender.email.trim().toLowerCase(), phone: sender.phone.trim() },
    recipient: { ...recipient, name: recipient.name.trim(), line1: recipient.line1.trim(), line2: recipient.line2.trim() },
  };
}
