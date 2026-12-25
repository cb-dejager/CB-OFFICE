import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ user: null }, { status: 401 });
  return Response.json({ user: { id: user.id, email: user.email, name: user.name, locale: user.locale } });
}
export async function PUT(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.isDemo) return Response.json({ error: 'Unauthorized' }, { status: 403 });
  const data = await request.json().catch(() => null);
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  if (!name || name.length > 130) return Response.json({ error: 'Invalid name' }, { status: 400 });
  await db
    .update(users)
    .set({ name, locale: data.locale === 'de' ? 'de' : 'nl' })
    .where(eq(users.id, user.id));
  return Response.json({ ok: true });
}
