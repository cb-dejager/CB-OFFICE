import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { letters, letterVersions } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { isId } from '@/lib/office';

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user || user.isDemo) return Response.json({ error: 'Private account required' }, { status: 403 });
  const { id } = await params;
  const [doc] = isId(id)
    ? await db
        .select({ id: letters.id })
        .from(letters)
        .where(and(eq(letters.userId, user.id), eq(letters.id, id)))
        .limit(1)
    : [];
  if (!doc) return Response.json({ error: 'Not found' }, { status: 404 });
  const versions = await db
    .select({ id: letterVersions.id, savedAt: letterVersions.savedAt, document: letterVersions.document })
    .from(letterVersions)
    .where(and(eq(letterVersions.userId, user.id), eq(letterVersions.letterId, id)))
    .orderBy(desc(letterVersions.savedAt))
    .limit(10);
  return Response.json({ versions }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function DELETE(_: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user || user.isDemo) return Response.json({ error: 'Private account required' }, { status: 403 });
  const { id } = await params;
  if (!isId(id)) return Response.json({ error: 'Not found' }, { status: 404 });
  await db
    .delete(letterVersions)
    .where(and(eq(letterVersions.userId, user.id), eq(letterVersions.letterId, id)));
  return Response.json({ ok: true });
}
