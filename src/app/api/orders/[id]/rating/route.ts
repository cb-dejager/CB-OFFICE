import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { orders } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { isId } from '@/lib/office';
import { readJsonBody } from '@/lib/request-body';
import { shippedLetter } from '@/lib/shipping-proof';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.isDemo) return Response.json({ error: 'Unauthorized' }, { status: 403 });
  const { id } = await params;
  const data = await readJsonBody(request, 2_000);
  const stars: unknown = data?.stars;
  if (
    !isId(id) ||
    (stars !== null && (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5))
  ) {
    return Response.json({ error: 'Invalid rating' }, { status: 422 });
  }
  // No extra row, no order-state transition, no duplicated notifications. Null withdraws consent.
  const [updated] = await db
    .update(orders)
    .set({ serviceRating: stars })
    .where(and(eq(orders.id, id), eq(orders.userId, user.id), shippedLetter))
    .returning({ stars: orders.serviceRating });
  if (!updated) return Response.json({ error: 'Not available' }, { status: 404 });
  return Response.json(updated, { headers: { 'Cache-Control': 'private, no-store' } });
}
