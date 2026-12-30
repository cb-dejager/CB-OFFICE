import { db } from '@/db';
import { letters } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth';
import { isId } from '@/lib/office';
import { saveLetter } from '@/lib/letter-store';

type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const [letter] = isId(id)
    ? await db
        .select()
        .from(letters)
        .where(and(eq(letters.id, id), eq(letters.userId, user.id)))
        .limit(1)
    : [];
  if (!letter) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json({ letter }, { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function PUT(req: Request, { params }: Context) {
  return saveLetter(req, (await params).id);
}
export async function DELETE(_: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  if (!isId(id)) return Response.json({ error: 'Invalid' }, { status: 400 });
  await db.delete(letters).where(and(eq(letters.id, id), eq(letters.userId, user.id)));
  return Response.json({ ok: true });
}
