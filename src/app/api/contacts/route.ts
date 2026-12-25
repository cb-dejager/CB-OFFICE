import { writeAddress } from '@/lib/addresses';
import { NextResponse } from 'next/server';
import { db } from '@/db';
import { contacts } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  const rows = await db.select().from(contacts).where(eq(contacts.userId, user.id)).orderBy(contacts.name);
  return NextResponse.json({ contacts: rows });
}
export async function POST(req: Request) {
  return writeAddress(req, false);
}
