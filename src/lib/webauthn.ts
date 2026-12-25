import { randomUUID } from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import { db } from '@/db';
import { webauthnChallenges } from '@/db/schema';

export const PASSKEY_CHALLENGE_MS = 5 * 60 * 1000;

export function webAuthnConfig(request: Request) {
  const url = new URL(request.url);
  const requestHost = request.headers.get('host') || url.host;
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || requestHost;
  const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || url.protocol.replace(':', '');
  const origin = process.env.APP_ORIGIN?.replace(/\/$/, '') || `${protocol}://${host}`;
  const configuredRpId = process.env.WEBAUTHN_RP_ID?.trim();
  const rpID = configuredRpId || new URL(origin).hostname;
  return { origin, rpID, rpName: 'CollaBrains Office' };
}

export async function storeChallenge(values: typeof webauthnChallenges.$inferInsert) {
  await db.delete(webauthnChallenges).where(lt(webauthnChallenges.expiresAt, new Date()));
  await db.insert(webauthnChallenges).values(values);
}

export async function consumeChallenge(challenge: string, kind: 'register' | 'login') {
  const [record] = await db
    .delete(webauthnChallenges)
    .where(
      and(
        eq(webauthnChallenges.challenge, challenge),
        eq(webauthnChallenges.kind, kind),
        gt(webauthnChallenges.expiresAt, new Date()),
      ),
    )
    .returning();
  return record ?? null;
}

export function newUserHandle() {
  const id = randomUUID();
  return { id, bytes: new Uint8Array(Buffer.from(id.replaceAll('-', ''), 'hex')) };
}

export function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function publicUser(user: { id: string; email: string; name: string | null }) {
  return { id: user.id, email: user.email, name: user.name || user.email.split('@')[0] };
}
