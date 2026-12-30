import { NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { newUserHandle, storeChallenge, validEmail, webAuthnConfig, PASSKEY_CHALLENGE_MS } from '@/lib/webauthn';
import { readJsonBody } from '@/lib/request-body';

export async function POST(request: Request) {
  const data = await readJsonBody(request, 4_000) as { name?: unknown; email?: unknown; locale?: unknown } | null;
  const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  if (!validEmail(email) || !name || name.length > 180) {
    return NextResponse.json({ error: 'Vul je naam en een geldig e-mailadres in.' }, { status: 400 });
  }
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) return NextResponse.json({ error: 'Dit adres heeft al een account. Log in met je passkey.' }, { status: 409 });

  const handle = newUserHandle();
  const { rpID, rpName } = webAuthnConfig(request);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: handle.bytes,
    userName: email,
    userDisplayName: name,
    attestationType: 'none',
    timeout: PASSKEY_CHALLENGE_MS,
    authenticatorSelection: {
      residentKey: 'required',
      requireResidentKey: true,
      userVerification: 'required',
    },
  });
  await storeChallenge({
    challenge: options.challenge,
    kind: 'register',
    userId: handle.id,
    email,
    displayName: name,
    locale: data?.locale === 'de' ? 'de' : 'nl',
    expiresAt: new Date(Date.now() + PASSKEY_CHALLENGE_MS),
  });
  return NextResponse.json(options, { headers: { 'Cache-Control': 'no-store' } });
}
