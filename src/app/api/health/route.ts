import { db } from '@/db';
import { sql } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

// Bounded by the pool's connectionTimeoutMillis, so an unreachable database
// fails the Docker health check instead of hanging it.
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json(
      { ok: false, db: 'unreachable' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
