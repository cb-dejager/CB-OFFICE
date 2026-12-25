import { NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { storeChallenge, webAuthnConfig, PASSKEY_CHALLENGE_MS } from '@/lib/webauthn';

export async function POST(request: Request) {
  const { rpID } = webAuthnConfig(request);
  // No allowCredentials: the device can offer every discoverable passkey for
  // this RP, so returning users never need to type an e-mail address.
  const options = await generateAuthenticationOptions({
    rpID,
    timeout: PASSKEY_CHALLENGE_MS,
    userVerification: 'required',
  });
  await storeChallenge({
    challenge: options.challenge,
    kind: 'login',
    expiresAt: new Date(Date.now() + PASSKEY_CHALLENGE_MS),
  });
  return NextResponse.json(options, { headers: { 'Cache-Control': 'no-store' } });
}
