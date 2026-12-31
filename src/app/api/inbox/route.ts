import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { claimInbox, getMyInbox, validateHandle } from '@/lib/inbox';
import { readJsonBody } from '@/lib/request-body';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  return NextResponse.json(await getMyInbox(user.id), { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  const body: unknown = await readJsonBody(req, 2_000);
  if (body === null) return NextResponse.json({ error: 'invalid-body' }, { status: 400 });
  const raw = (body as { handle?: unknown })?.handle;
  if (typeof raw !== 'string') return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const { verdict } = validateHandle(raw);
  if (verdict === 'invalid') return NextResponse.json({ error: 'invalid' }, { status: 400 });
  if (verdict === 'reserved') return NextResponse.json({ error: 'reserved' }, { status: 400 });
  const displayName = user.name?.trim() || user.email || 'Office klant';
  const result = await claimInbox(user.id, raw, displayName);
  if (result.ok) return NextResponse.json({ email: result.email });
  const status =
    result.error === 'not-entitled' || result.error === 'suspended'
      ? 403
      : result.error === 'already-active' || result.error === 'taken'
        ? 409
        : result.error === 'unconfigured'
          ? 503
          : 502;
  return NextResponse.json({ error: result.error }, { status });
}
