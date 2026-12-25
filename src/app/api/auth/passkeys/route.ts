import { NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import type { WebAuthnCredential } from '@simplewebauthn/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { passkeys } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { storeChallenge, webAuthnConfig, PASSKEY_CHALLENGE_MS } from '@/lib/webauthn';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const credentials = await db.select({
    id: passkeys.id,
    name: passkeys.name,
    deviceType: passkeys.deviceType,
    backedUp: passkeys.backedUp,
    lastUsedAt: passkeys.lastUsedAt,
    createdAt: passkeys.createdAt,
  }).from(passkeys).where(eq(passkeys.userId, user.id)).orderBy(desc(passkeys.createdAt));
  return NextResponse.json({ passkeys: credentials }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.isDemo) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const existing = await db.select().from(passkeys).where(eq(passkeys.userId, user.id));
  const { rpID, rpName } = webAuthnConfig(request);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: new Uint8Array(Buffer.from(user.id.replaceAll('-', ''), 'hex')),
    userName: user.email,
    userDisplayName: user.name || user.email,
    attestationType: 'none',
    timeout: PASSKEY_CHALLENGE_MS,
    excludeCredentials: existing.map((credential) => ({
      id: credential.id,
      transports: credential.transports as WebAuthnCredential['transports'],
    })),
    authenticatorSelection: {
      residentKey: 'required',
      requireResidentKey: true,
      userVerification: 'required',
    },
  });
  await storeChallenge({
    challenge: options.challenge,
    kind: 'register',
    userId: user.id,
    locale: user.locale,
    expiresAt: new Date(Date.now() + PASSKEY_CHALLENGE_MS),
  });
  return NextResponse.json(options, { headers: { 'Cache-Control': 'no-store' } });
}
