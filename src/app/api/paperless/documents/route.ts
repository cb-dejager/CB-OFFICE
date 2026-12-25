import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { listArchive } from '@/lib/paperless';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!(await getCurrentUser())) {
    return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
  const status = await listArchive(url.searchParams.get('q') ?? '', page);
  return NextResponse.json(status);
}
