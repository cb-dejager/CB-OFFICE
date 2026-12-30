import { and, eq, ne, or, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { orders } from '@/db/schema';
import { getCurrentUser, verifyAdmin } from '@/lib/auth';
import { isId } from '@/lib/office';
import { readJsonBody } from '@/lib/request-body';
import { accountOrder, customerOrder, recordMilestone } from '@/lib/order-store';
import { scheduleEmails } from '@/lib/order-emails';

type Context = { params: Promise<{ id: string }> };
const forbidden = () => Response.json({ error: 'Unauthorized' }, { status: 403 });
const conflict = () => Response.json({ error: 'Cannot update this order' }, { status: 409 });
export async function GET(_: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return forbidden();
  const order = await accountOrder((await params).id, user.id);
  if (!order) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json(
    { order: customerOrder(order) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
export async function PUT(req: Request, { params }: Context) {
  const { id } = await params;
  if (!isId(id)) return Response.json({ error: 'Invalid id' }, { status: 400 });
  const input = await readJsonBody(req, 8_000);
  const status = input?.status;
  if (status === 'cancelled') {
    const user = await getCurrentUser();
    if (!user) return forbidden();
    const cancelled = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(orders)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(
          and(
            eq(orders.id, id),
            eq(orders.userId, user.id),
            eq(orders.checkoutMode, 'preview'),
            eq(orders.status, 'test'),
          ),
        )
        .returning();
      if (row) await recordMilestone(tx, row, 'cancelled');
      return row;
    });
    return cancelled ? Response.json({ order: customerOrder(cancelled) }) : conflict();
  }
  if (!(await verifyAdmin())) return forbidden();
  if (status !== 'printed' && status !== 'sent')
    return Response.json({ error: 'Invalid status' }, { status: 422 });
  const trackingCode =
    typeof input.trackingCode === 'string' ? input.trackingCode.replace(/\s/g, '').toUpperCase() : '';
  if (trackingCode && !/^[A-Z0-9-]{5,45}$/.test(trackingCode))
    return Response.json({ error: 'Invalid code' }, { status: 422 });
  const order = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
    if (!current) return null;
    if (current.checkoutMode !== 'preview' && !current.paidAt) return null;
    const now = new Date();
    if (status === 'printed' && !['test', 'paid'].includes(current.status || '')) return null;
    if (status === 'sent' && current.status !== 'printed') return null;
    if (
      status === 'sent' &&
      current.checkoutMode === 'live' &&
      current.shippingMethod === 'registered' &&
      !trackingCode
    )
      return null;
    const changes =
      status === 'sent' ? { sentAt: now, trackingCode: trackingCode || null } : { printedAt: now };
    const [saved] = await tx
      .update(orders)
      .set({ status, ...changes, updatedAt: now })
      .where(eq(orders.id, id))
      .returning();
    await recordMilestone(tx, saved, status);
    return saved;
  });
  if (!order) return conflict();
  if (status === 'sent' && order.checkoutMode === 'live') scheduleEmails();
  return Response.json({ order: customerOrder(order) });
}
export async function DELETE(_: Request, { params }: Context) {
  if (!(await verifyAdmin())) return forbidden();
  const { id } = await params;
  if (!isId(id)) return Response.json({ error: 'Invalid id' }, { status: 400 });
  // Do not allow operators to remove financial records or a still-open hosted session.
  const [removed] = await db
    .delete(orders)
    .where(
      and(
        eq(orders.id, id),
        ne(orders.checkoutMode, 'live'),
        or(isNull(orders.stripeSessionId), ne(orders.status, 'pending')),
        ne(orders.status, 'processing'),
      ),
    )
    .returning({ id: orders.id });
  return removed ? Response.json({ ok: true }) : conflict();
}
