import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { hasPremium } from '@/lib/premium';
import { readJsonBody } from '@/lib/request-body';

export async function GET() {
  const user = await getCurrentUser();
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!user) return Response.json({ user: null }, { status: 401, headers });
  return Response.json(
    {
      user: { id: user.id, email: user.email, name: user.name, locale: user.locale },
      // De client ververst hiermee na een geslaagde betaling zonder herladen.
      premium: await hasPremium(user.id, user.isDemo),
    },
    { headers },
  );
}
export async function PUT(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.isDemo) return Response.json({ error: 'Unauthorized' }, { status: 403 });
  const data = await readJsonBody(request, 2_000);
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  if (!name || name.length > 130) return Response.json({ error: 'Invalid name' }, { status: 400 });
  await db
    .update(users)
    .set({ name, locale: data.locale === 'de' ? 'de' : 'nl' })
    .where(eq(users.id, user.id));
  return Response.json({ ok: true });
}
