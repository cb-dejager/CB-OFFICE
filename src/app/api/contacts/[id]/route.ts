import { writeAddress } from '@/lib/addresses';
import { isId } from '@/lib/office';
import { NextResponse } from 'next/server';
import { db } from '@/db';
import { contacts } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth';
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return writeAddress(req, false, (await params).id);
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  const { id } = await params;
  if (!isId(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
  await db.delete(contacts).where(and(eq(contacts.id, id), eq(contacts.userId, user.id)));
  return NextResponse.json({ ok: true });
}
