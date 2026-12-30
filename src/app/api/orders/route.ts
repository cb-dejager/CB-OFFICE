import { db } from '@/db';
import { orders } from '@/db/schema';
import { eq, desc, and, or, inArray, isNotNull } from 'drizzle-orm';
import { getCurrentUser, verifyAdmin } from '@/lib/auth';
import { customerOrder, OrderProblem, reserveOrder } from '@/lib/order-store';
import { hostedPayment } from '@/lib/payments';
import { scheduleEmails } from '@/lib/order-emails';
import { allowCall } from '@/lib/limits';
import { readJsonBody } from '@/lib/request-body';

export async function GET(req: Request) {
  const admin = new URL(req.url).searchParams.get('scope') === 'admin';
  const user = admin ? null : await getCurrentUser();
  if (admin && !(await verifyAdmin())) return Response.json({ error: 'Forbidden' }, { status: 403 });
  if (!admin && !user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const rows = await db
    .select()
    .from(orders)
    .where(
      user
        ? eq(orders.userId, user.id)
        : or(
            eq(orders.checkoutMode, 'preview'),
            and(inArray(orders.status, ['paid', 'printed', 'sent']), isNotNull(orders.paidAt)),
          ),
    )
    .orderBy(desc(orders.createdAt));
  return Response.json(
    { orders: rows.map(customerOrder) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!allowCall('checkout', user.id)) return Response.json({ error: 'limit' }, { status: 429 });
  const payload = await readJsonBody(req, 8_000);
  let orderId: string | undefined;
  try {
    const saved = await reserveOrder(user, payload);
    orderId = saved.id;
    const { order, url } = await hostedPayment(saved, 'resume');
    if (order.paidAt && order.checkoutMode === 'live') scheduleEmails();
    return Response.json(
      { order: customerOrder(order), url },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    if (error instanceof OrderProblem)
      return Response.json(
        { error: error.code, orderId: error.orderId || orderId },
        { status: error.status },
      );
    return Response.json(
      { error: orderId ? 'provider' : 'storage', orderId },
      { status: orderId ? 502 : 500 },
    );
  }
}
