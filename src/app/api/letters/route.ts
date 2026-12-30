import { db } from '@/db';
import { letters } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth';
import { saveLetter } from '@/lib/letter-store';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  return Response.json({
    letters: await db
      .select()
      .from(letters)
      .where(eq(letters.userId, user.id))
      .orderBy(desc(letters.updatedAt)),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function POST(req: Request) {
  return saveLetter(req);
}
