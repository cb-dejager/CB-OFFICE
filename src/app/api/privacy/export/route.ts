import { NextResponse } from 'next/server';
import { db } from '@/db';
import { users, letters, contacts, profiles, deadlines, orders, letterVersions } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth';
import { customerOrder } from '@/lib/order-store';
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  const [u] = await db.select().from(users).where(eq(users.id, user.id));
  const data = {
    account: { id: u.id, email: u.email, name: u.name, createdAt: u.createdAt },
    letters: await db.select().from(letters).where(eq(letters.userId, user.id)),
    versions: await db.select().from(letterVersions).where(eq(letterVersions.userId, user.id)),
    contacts: await db.select().from(contacts).where(eq(contacts.userId, user.id)),
    profiles: await db.select().from(profiles).where(eq(profiles.userId, user.id)),
    deadlines: await db.select().from(deadlines).where(eq(deadlines.userId, user.id)),
    orders: (await db.select().from(orders).where(eq(orders.userId, user.id))).map(customerOrder),
    exportedAt: new Date().toISOString(),
  };
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename=collabrains-office-export.json',
    },
  });
}
