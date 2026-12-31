import { NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import type { RegistrationResponseJSON } from '@simplewebauthn/browser';
import { db } from '@/db';
import { passkeys } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { consumeChallenge, webAuthnConfig } from '@/lib/webauthn';
import { readJsonBody } from '@/lib/request-body';

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const data = await readJsonBody(request, 16_000) as { response?: RegistrationResponseJSON; challenge?: unknown } | null;
  const response = data?.response;
  const challenge = typeof data?.challenge === 'string' ? data.challenge : '';
  if (!response?.id || !challenge) return NextResponse.json({ error: 'Ongeldige passkey-reactie.' }, { status: 400 });
  const pending = await consumeChallenge(challenge, 'register');
  // An account-add challenge deliberately has no e-mail payload and is bound to
  // the same user as the current session, never merely to data from the client.
  if (!pending || pending.email || pending.userId !== user.id) {
    return NextResponse.json({ error: 'Deze passkey-ceremonie is verlopen of ongeldig.' }, { status: 400 });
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
  const [created] = await db.insert(passkeys).values({
    id: credential.id,
    userId: user.id,
    publicKey: Buffer.from(credential.publicKey).toString('base64url'),
    counter: credential.counter,
    transports: credential.transports || [],
    deviceType: credentialDeviceType,
    backedUp: credentialBackedUp,
    name: credentialBackedUp ? 'Gesynchroniseerde passkey' : 'Extra apparaat-passkey',
  }).onConflictDoNothing().returning({ id: passkeys.id });
  if (!created) return NextResponse.json({ error: 'Deze passkey is al gekoppeld.' }, { status: 409 });
  return NextResponse.json({ ok: true, verified: true });
}
