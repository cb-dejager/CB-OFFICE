import { NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { orders, users } from '@/db/schema';
import { cookieOptions, getCurrentUser } from '@/lib/auth';

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (user.isDemo) return NextResponse.json({ error: 'Demo-account is beschermd' }, { status: 409 });
  const data = await req.json().catch(() => null);
  if (!['VERWIJDEREN', 'LÖSCHEN'].includes(data?.confirm))
    return NextResponse.json({ error: 'Ongeldige bevestiging' }, { status: 400 });
  const removed = await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
    const [open] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.userId, user.id),
          eq(orders.checkoutMode, 'live'),
          inArray(orders.status, ['pending', 'processing', 'paid', 'printed']),
        ),
      )
      .limit(1);
    if (open) return false;
    await tx.delete(orders).where(eq(orders.userId, user.id));
    await tx.delete(users).where(eq(users.id, user.id));
    return true;
  });
  if (!removed) return NextResponse.json({ error: 'Pending fulfilment' }, { status: 409 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set('cbo_session', '', cookieOptions(req, 0));
  return response;
}
