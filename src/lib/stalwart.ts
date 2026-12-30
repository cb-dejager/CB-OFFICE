// Server-only. Cliënt voor de Stalwart mailserver (management REST-API).
// De API-vorm is geverifieerd tegen de officiële webadmin-implementatie:
//   POST   {origin}/api/principal          → maak principal aan (retourneert u32 id)
//   PATCH  {origin}/api/principal/{name}   → partial update (action/field/value)
//   DELETE {origin}/api/principal/{name}   → verwijder principal
//   Auth:  Authorization: Bearer <api-key>  (api-key met rol "user" + authenticate)
// Secrets mogen plaintext worden meegegeven; de server hash't ze zelf en
// weigert zwakke wachtwoorden — stuur dus een lang willekeurig wachtwoord.
import { randomBytes } from 'crypto';

export class StalwartProblem extends Error {
  constructor(
    public code: 'unconfigured' | 'create-failed' | 'update-failed' | 'delete-failed',
    public status = 502,
  ) {
    super(code);
  }
}

export interface StalwartConfig {
  /** Origin zonder pad, bijv. http://100.64.0.40:8080 */
  origin: string;
  token: string;
  /** Inbox-domein, bijv. in.collabrains.nl */
  domain: string;
}

export function stalwartConfig(): StalwartConfig | null {
  const raw = process.env.STALWART_URL?.trim().replace(/\/+$/, '');
  const token = process.env.STALWART_ADMIN_TOKEN?.trim();
  const domain = process.env.STALWART_INBOX_DOMAIN?.trim().toLowerCase();
  if (!raw || !token || !domain) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return { origin: url.origin, token, domain };
  } catch {
    return null;
  }
}
export function stalwartConfigured(): boolean {
  return !!stalwartConfig();
}

export function inboxEmail(handle: string): string {
  const cfg = stalwartConfig();
  return cfg ? `${handle}@${cfg.domain}` : '';
}

const TIMEOUT_MS = 12_000;

async function request(
  method: 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  failure: StalwartProblem['code'] = 'create-failed',
) {
  const cfg = stalwartConfig();
  if (!cfg) throw new StalwartProblem('unconfigured');
  let res: Response;
  try {
    res = await fetch(`${cfg.origin}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    throw new StalwartProblem(failure);
  }
  if (!res.ok) throw new StalwartProblem(failure, res.status);
  return res;
}

/**
 * Maak een individuele Stalwart-principal voor de klant-inbox aan.
 * Geeft het numerieke Stalwart-id terug (of null als de server dat niet teruggeeft).
 */
export async function createInbox(handle: string, displayName: string): Promise<{ email: string; stalwartId: number | null }> {
  const cfg = stalwartConfig();
  if (!cfg) throw new StalwartProblem('unconfigured');
  const email = `${handle}@${cfg.domain}`;
  // Lang willekeurig wachtwoord; de klant logt in via webmail/SSO op het domein.
  const secret = randomBytes(18).toString('base64url');
  const res = await request('POST', '/api/principal', {
    type: 'individual',
    name: handle,
    description: `CollaBrains Office · ${displayName}`.slice(0, 250),
    secrets: [secret],
    emails: [email],
    roles: ['user'],
  });
  let stalwartId: number | null = null;
  try {
    const data: unknown = await res.json();
    if (typeof data === 'number') stalwartId = data;
    else if (data && typeof data === 'object' && 'id' in data && typeof (data as { id?: unknown }).id === 'number')
      stalwartId = (data as { id: number }).id;
  } catch {
    // Id is nice-to-have; de principal bestaat al als de POST geslaagd is.
  }
  return { email, stalwartId };
}

/** Verwijder een klant-inbox (bijv. bij opzeggen; meestal NIET automatisch). */
export async function deleteInbox(handle: string): Promise<void> {
  await request('DELETE', `/api/principal/${encodeURIComponent(handle)}`, undefined, 'delete-failed');
}
