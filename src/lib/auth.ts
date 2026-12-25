import { cookies } from 'next/headers';
import { db } from '@/db';
import { users, sessions, adminSessions } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { scryptSync, randomBytes, createHash, timingSafeEqual } from 'crypto';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [salt, hash] = stored.split(':');
    const candidate = scryptSync(password, salt, 64).toString('hex');
    return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(candidate, 'hex'));
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ userId, tokenHash, expiresAt });
  return token;
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get('cbo_session')?.value;
  if (!token) return null;
  const tokenHash = hashToken(token);
  const rows = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
  if (!rows.length) return null;
  const s = rows[0];
  if (new Date(s.expiresAt) < new Date()) return null;
  const u = await db.select().from(users).where(eq(users.id, s.userId)).limit(1);
  return u[0] ?? null;
}

export async function deleteSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get('cbo_session')?.value;
  if (token) {
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }
}

// Pre-existing preview credentials must not unlock a live print room.
function adminVerifier() {
  return (
    process.env.ADMIN_PASSWORD_HASH ||
    (process.env.OFFICE_CHECKOUT?.trim() !== 'live' ? process.env.PREVIEW_ADMIN_HASH : undefined)
  );
}

export function checkAdmin(password: unknown) {
  if (typeof password !== 'string' || !password || password.length > 512) return false;
  const configured = process.env.ADMIN_PASSWORD;
  if (configured)
    return timingSafeEqual(Buffer.from(hashToken(password)), Buffer.from(hashToken(configured)));
  const verifier = adminVerifier();
  return !!verifier && verifyPassword(password, verifier);
}

// Invalidate the session when the administrator rotates the credential.
function adminHash(token: string) {
  return hashToken((process.env.ADMIN_PASSWORD || adminVerifier() || '') + ':' + token);
}

export async function createAdminSession() {
  const token = randomBytes(32).toString('hex');
  const tokenHash = adminHash(token);
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
  await db.insert(adminSessions).values({ tokenHash, expiresAt });
  return token;
}

export async function verifyAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get('cbo_admin')?.value;
  if (!token || !(process.env.ADMIN_PASSWORD || adminVerifier())) return false;
  const rows = await db
    .select()
    .from(adminSessions)
    .where(eq(adminSessions.tokenHash, adminHash(token)))
    .limit(1);
  if (!rows.length) return false;
  return new Date(rows[0].expiresAt) > new Date();
}

export async function deleteAdminSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get('cbo_admin')?.value;
  if (token) await db.delete(adminSessions).where(eq(adminSessions.tokenHash, adminHash(token)));
}

export function cookieOptions(req: Request, maxAge: number) {
  // Safari rejects Secure cookies over plain HTTP, even on localhost.
  // Never relax Secure on a public host or behind an HTTPS proxy.
  const host = req.headers.get('host') || '';
  const forwarded = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || host;
  const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
  const localHttp =
    loopback.test(host) &&
    loopback.test(forwarded) &&
    new URL(req.url).protocol === 'http:' &&
    !req.headers.get('x-forwarded-proto')?.includes('https');
  return {
    httpOnly: true,
    sameSite: localHttp ? ('lax' as const) : ('none' as const),
    partitioned: !localHttp,
    path: '/',
    maxAge,
    secure: !localHttp,
  };
}
