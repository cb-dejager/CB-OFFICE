import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { orders } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { readJsonBody } from '@/lib/request-body';

// Never expose customer details via a public order number lookup.
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const input = await readJsonBody(request, 2_000);
  const number = typeof input?.number === 'string' ? input.number.trim().toUpperCase() : '';
  if (!/^CBO-[A-Z\d-]{5,24}$/.test(number)) return Response.json({ error: 'Invalid' }, { status: 400 });
  const [row] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.userId, user.id), eq(orders.orderNumber, number)))
    .limit(1);
  if (!row) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json(row, { headers: { 'Cache-Control': 'private, no-store' } });
}
