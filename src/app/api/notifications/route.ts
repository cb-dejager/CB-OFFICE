import { NextResponse } from 'next/server';
import { db } from '@/db';
import { notifications } from '@/db/schema';
import { eq, desc, and } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth';
import { readJsonBody } from '@/lib/request-body';
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(30);
  const unread = rows.filter((r) => !r.isRead).length;
  return NextResponse.json({ notifications: rows, unread }, { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  const b = await readJsonBody(req, 2_000);
  if (!b) return NextResponse.json({ error: 'Ongeldige aanvraag' }, { status: 400 });
  if (b.action === 'mark_all')
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, user.id));
  if (b.action === 'mark_read' && b.id)
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, b.id), eq(notifications.userId, user.id)));
  return NextResponse.json({ ok: true });
}
