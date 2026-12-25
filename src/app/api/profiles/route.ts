import { writeAddress } from '@/lib/addresses';
import { NextResponse } from 'next/server';
import { db } from '@/db';
import { profiles } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth';
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  const rows = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .orderBy(desc(profiles.isDefault), desc(profiles.updatedAt));
  return NextResponse.json({ profiles: rows });
}
export async function POST(req: Request) {
  return writeAddress(req, true);
}
