import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { deadlines } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { writeTask } from '@/lib/deadline-store';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  return Response.json({
    deadlines: await db
      .select()
      .from(deadlines)
      .where(eq(deadlines.userId, user.id))
      .orderBy(asc(deadlines.actionDate)),
  });
}
export async function POST(req: Request) {
  return writeTask(req);
}
