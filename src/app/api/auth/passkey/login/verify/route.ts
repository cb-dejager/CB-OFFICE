import { NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import type { WebAuthnCredential } from '@simplewebauthn/server';
import type { AuthenticationResponseJSON } from '@simplewebauthn/browser';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { passkeys, users } from '@/db/schema';
import { consumeChallenge, publicUser, webAuthnConfig } from '@/lib/webauthn';
import { cookieOptions, createSession } from '@/lib/auth';
import { readJsonBody } from '@/lib/request-body';

export async function POST(request: Request) {
  const data = await readJsonBody(request, 16_000) as { response?: AuthenticationResponseJSON; challenge?: unknown } | null;
  const response = data?.response;
  const challenge = typeof data?.challenge === 'string' ? data.challenge : '';
  if (!response?.id || !challenge) return NextResponse.json({ error: 'Ongeldige passkey-reactie.' }, { status: 400 });

  const [pending, credentials] = await Promise.all([
    consumeChallenge(challenge, 'login'),
    db.select().from(passkeys).where(eq(passkeys.id, response.id)).limit(1),
  ]);
  const credential = credentials[0];
  if (!pending || !credential) {
    return NextResponse.json({ error: 'Deze aanmelding is verlopen of de passkey is onbekend.' }, { status: 400 });
  }

  const { origin, rpID } = webAuthnConfig(request);
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: pending.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: credential.id,
        publicKey: new Uint8Array(Buffer.from(credential.publicKey, 'base64url')),
        counter: credential.counter,
        transports: credential.transports as WebAuthnCredential['transports'],
      },
    });
  } catch {
    return NextResponse.json({ error: 'De passkey kon niet worden geverifieerd.' }, { status: 401 });
  }
  if (!verification.verified) return NextResponse.json({ error: 'Aanmelding geweigerd.' }, { status: 401 });

  const [account] = await db.select().from(users).where(eq(users.id, credential.userId)).limit(1);
  if (!account || account.isDemo) return NextResponse.json({ error: 'Dit account is niet beschikbaar.' }, { status: 403 });
  await db.update(passkeys).set({
    counter: verification.authenticationInfo.newCounter,
    backedUp: verification.authenticationInfo.credentialBackedUp,
    lastUsedAt: new Date(),
  }).where(eq(passkeys.id, credential.id));

  const token = await createSession(account.id);
  const result = NextResponse.json({ ok: true, verified: true, user: publicUser(account) });
  result.cookies.set('cbo_session', token, cookieOptions(request, 7 * 24 * 60 * 60));
  return result;
}
