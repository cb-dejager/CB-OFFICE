import { NextResponse } from 'next/server';
import { checkAdmin, createAdminSession, cookieOptions } from '@/lib/auth';
import { readJsonBody } from '@/lib/request-body';

const failures = new Map<string, { count: number; until: number }>();
export async function POST(req: Request) {
  const address =
    req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown';
  const now = Date.now();
  for (const [ip, entry] of failures) if (entry.until <= now) failures.delete(ip);
  const entry = failures.get(address) || { count: 0, until: now + 15 * 60_000 };
  if (entry.count >= 10) return NextResponse.json({ error: 'Probeer het later opnieuw.' }, { status: 429 });
  const input = await readJsonBody(req, 2_000);
  if (!checkAdmin(input?.password)) {
    failures.set(address, { ...entry, count: entry.count + 1 });
    return NextResponse.json({ error: 'Onjuist wachtwoord' }, { status: 401 });
  }
  failures.delete(address);
  const token = await createAdminSession();
  const res = NextResponse.json({ ok: true });
  res.cookies.set('cbo_admin', token, cookieOptions(req, 12 * 60 * 60));
  return res;
}
