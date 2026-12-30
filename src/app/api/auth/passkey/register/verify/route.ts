import { NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import type { RegistrationResponseJSON } from '@simplewebauthn/browser';
import { db } from '@/db';
import { passkeys, profiles, users } from '@/db/schema';
import { consumeChallenge, publicUser, webAuthnConfig } from '@/lib/webauthn';
import { cookieOptions, createSession } from '@/lib/auth';
import { readJsonBody } from '@/lib/request-body';

export async function POST(request: Request) {
  const data = await readJsonBody(request, 16_000) as { response?: RegistrationResponseJSON; challenge?: unknown } | null;
  const response = data?.response;
  const challenge = typeof data?.challenge === 'string' ? data.challenge : '';
  if (!response?.id || !challenge) return NextResponse.json({ error: 'Ongeldige passkey-reactie.' }, { status: 400 });
  const pending = await consumeChallenge(challenge, 'register');
  if (!pending?.userId || !pending.email || !pending.displayName) {
    return NextResponse.json({ error: 'Deze registratie is verlopen of al gebruikt. Probeer opnieuw.' }, { status: 400 });
  }

  const { origin, rpID } = webAuthnConfig(request);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: pending.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch {
    return NextResponse.json({ error: 'De passkey kon niet worden geverifieerd.' }, { status: 400 });
  }
  if (!verification.verified || !verification.registrationInfo) {
    return NextResponse.json({ error: 'De passkey kon niet worden geverifieerd.' }, { status: 400 });
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const account = await db.transaction(async (tx) => {
    const [created] = await tx.insert(users).values({
      id: pending.userId!,
      email: pending.email!,
      name: pending.displayName!,
      locale: pending.locale === 'de' ? 'de' : 'nl',
      isDemo: false,
    }).onConflictDoNothing().returning();
    if (!created) return null;
    await tx.insert(passkeys).values({
      id: credential.id,
      userId: created.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      transports: credential.transports || [],
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      name: credentialBackedUp ? 'Gesynchroniseerde passkey' : 'Apparaat-passkey',
      lastUsedAt: new Date(),
    });
    await tx.insert(profiles).values({
      userId: created.id,
      label: created.locale === 'de' ? 'Mein Profil' : 'Mijn profiel',
      email: created.email,
      fullName: created.name || '',
      country: created.locale === 'de' ? 'DE' : 'NL',
      isDefault: true,
    });
    return created;
  });
  if (!account) return NextResponse.json({ error: 'Dit adres heeft al een account.' }, { status: 409 });

  const token = await createSession(account.id);
  const result = NextResponse.json({ ok: true, verified: true, user: publicUser(account) });
  result.cookies.set('cbo_session', token, cookieOptions(request, 7 * 24 * 60 * 60));
  return result;
}
