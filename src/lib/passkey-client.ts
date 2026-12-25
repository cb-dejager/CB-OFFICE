'use client';

import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';

export type PasskeyAccount = { id: string; email: string; name: string };

async function jsonRequest<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? '{}' : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'De passkey-aanvraag is mislukt.');
  return data;
}

export function passkeysSupported() {
  return typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;
}

export async function registerWithPasskey(input: { name: string; email: string; locale: 'nl' | 'de' }) {
  if (!passkeysSupported()) throw new Error('Deze browser ondersteunt geen passkeys. Gebruik een actuele browser op een beveiligde verbinding.');
  const options = await jsonRequest<PublicKeyCredentialCreationOptionsJSON>('/api/auth/passkey/register/options', input);
  const credential = await startRegistration({ optionsJSON: options });
  return jsonRequest<{ ok: true; user: PasskeyAccount }>('/api/auth/passkey/register/verify', {
    response: credential,
    challenge: options.challenge,
  });
}

export async function addPasskeyToAccount() {
  if (!passkeysSupported()) throw new Error('Deze browser ondersteunt geen passkeys.');
  const options = await jsonRequest<PublicKeyCredentialCreationOptionsJSON>('/api/auth/passkeys');
  const credential = await startRegistration({ optionsJSON: options });
  return jsonRequest<{ ok: true }>('/api/auth/passkeys/verify', {
    response: credential,
    challenge: options.challenge,
  });
}

export async function signInWithPasskey() {
  if (!passkeysSupported()) throw new Error('Deze browser ondersteunt geen passkeys. Gebruik een actuele browser op een beveiligde verbinding.');
  const options = await jsonRequest<PublicKeyCredentialRequestOptionsJSON>('/api/auth/passkey/login/options');
  const credential = await startAuthentication({ optionsJSON: options });
  return jsonRequest<{ ok: true; user: PasskeyAccount }>('/api/auth/passkey/login/verify', {
    response: credential,
    challenge: options.challenge,
  });
}

export function passkeyError(error: unknown, nl: string, de: string, german: boolean) {
  if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError')) {
    return german ? 'Passkey-Bestätigung abgebrochen. Du kannst es erneut versuchen.' : 'Passkey-bevestiging geannuleerd. Je kunt het opnieuw proberen.';
  }
  if (error instanceof DOMException && error.name === 'InvalidStateError') {
    return german ? 'Dieser Passkey ist bereits registriert.' : 'Deze passkey is al geregistreerd.';
  }
  return error instanceof Error && error.message ? error.message : german ? de : nl;
}
