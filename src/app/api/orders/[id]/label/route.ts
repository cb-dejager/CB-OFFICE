import { getCurrentUser, verifyAdmin } from '@/lib/auth';
import { isId } from '@/lib/office';
import { accountOrder } from '@/lib/order-store';
import { ensureLabel } from '@/lib/shipping/assign';
import { labelBuffer } from '@/lib/shipping/label-pdf';
import { labelInput } from '@/lib/shipping/order-label';

type Context = { params: Promise<{ id: string }> };

/** Het label van dit poststuk: de PDF van de vervoerder, of onze eigen A6. */
export async function GET(_: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  if (!isId(id)) return Response.json({ error: 'Invalid id' }, { status: 400 });
  const order = await accountOrder(id, user.id);
  if (!order) return Response.json({ error: 'Not found' }, { status: 404 });
  if (!order.paidAt && order.checkoutMode !== 'preview')
    return Response.json({ error: 'Not paid yet' }, { status: 409 });
  if (order.label?.url) return Response.redirect(order.label.url, 302);
  const input = labelInput(order);
  if (!input) return Response.json({ error: 'No barcode yet' }, { status: 409 });
  const pdf = await labelBuffer(input);
  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="label-${order.orderNumber}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

/**
 * Opnieuw aanvragen (printkamer of beheerder). Nuttig als de vervoerder net
 * niet bereikbaar was: de code blijft dezelfde, alleen het label wordt opnieuw
 * opgehaald.
 */
export async function POST(_: Request, { params }: Context) {
  if (!(await verifyAdmin())) return Response.json({ error: 'Unauthorized' }, { status: 403 });
  const { id } = await params;
  if (!isId(id)) return Response.json({ error: 'Invalid id' }, { status: 400 });
  const label = await ensureLabel(id);
  if (!label) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json({ label }, { headers: { 'Cache-Control': 'private, no-store' } });
}
