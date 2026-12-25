import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { passkeys } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const result = await db.transaction(async (tx) => {
    const existing = await tx.select({ id: passkeys.id }).from(passkeys).where(eq(passkeys.userId, user.id)).for('update');
    if (!existing.some((credential) => credential.id === id)) return 'missing' as const;
    if (existing.length <= 1) return 'last' as const;
    await tx.delete(passkeys).where(and(eq(passkeys.id, id), eq(passkeys.userId, user.id)));
    return 'deleted' as const;
  });
  if (result === 'last') return NextResponse.json({ error: 'Je laatste passkey kan niet worden verwijderd.' }, { status: 409 });
  if (result === 'missing') return NextResponse.json({ error: 'Passkey niet gevonden.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
