import { getCurrentUser } from '@/lib/auth';
import { accountOrder, customerOrder, OrderProblem } from '@/lib/order-store';
import { hostedPayment, labelSafely } from '@/lib/payments';
import { scheduleEmails } from '@/lib/order-emails';
import { allowCall } from '@/lib/limits';
import { readJsonBody } from '@/lib/request-body';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!allowCall('checkout', user.id)) return Response.json({ error: 'limit' }, { status: 429 });
  const input = await readJsonBody(req, 2_000);
  if (!['refresh', 'resume', 'cancel'].includes(input?.action))
    return Response.json({ error: 'action' }, { status: 400 });
  const item = await accountOrder((await params).id, user.id);
  if (!item) return Response.json({ error: 'Not found' }, { status: 404 });
  if (item.checkoutMode === 'preview' || user.isDemo)
    return Response.json({ error: 'simulation' }, { status: 409 });
  try {
    const { order, url } = await hostedPayment(item, input.action);
    if (order.status === 'paid') await labelSafely(order.id);
    if (order.paidAt && order.checkoutMode === 'live') scheduleEmails();
    return Response.json(
      { order: customerOrder(order), url },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    return Response.json(
      { error: 'Payment unavailable' },
      { status: err instanceof OrderProblem ? err.status : 502 },
    );
  }
}
