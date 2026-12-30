import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getBrainiMemory, saveBrainiMemory, validateBrainiMemory } from '@/lib/braini-memory';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  return NextResponse.json(await getBrainiMemory(user.id));
}

export async function PUT(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  const parsed = validateBrainiMemory(await req.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  await saveBrainiMemory(user.id, parsed.memory);
  return NextResponse.json({ ok: true, ...parsed.memory });
}
