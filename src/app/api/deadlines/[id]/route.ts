import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { deadlines } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { isId } from '@/lib/office';
import { writeTask } from '@/lib/deadline-store';

type Context = { params: Promise<{ id: string }> };
export async function PUT(req: Request, { params }: Context) {
  return writeTask(req, (await params).id);
}
export async function DELETE(_: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  if (!isId(id)) return Response.json({ error: 'Invalid id' }, { status: 400 });
  await db.delete(deadlines).where(and(eq(deadlines.userId, user.id), eq(deadlines.id, id)));
  return Response.json({ ok: true });
}
