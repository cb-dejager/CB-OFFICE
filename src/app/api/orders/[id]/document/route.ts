import { getCurrentUser, verifyAdmin } from '@/lib/auth';
import { isId } from '@/lib/office';
import { createPdf } from '@/lib/printing';
import { accountOrder } from '@/lib/order-store';
import { printableLetter } from '@/lib/shipping/order-label';

type Context = { params: Promise<{ id: string }> };

/**
 * De definitieve brief van deze bestelling, precies zoals hij de printer in
 * gaat: met de QR en de code van dit poststuk in het adresvenster. De klant
 * ziet hem na betaling, de printkamer downloadt dezelfde PDF.
 */
export async function GET(_: Request, { params }: Context) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  if (!isId(id)) return Response.json({ error: 'Invalid id' }, { status: 400 });
  const order = await accountOrder(id, user.id);
  if (!order) return Response.json({ error: 'Not found' }, { status: 404 });
  const staff = await verifyAdmin();
  if (order.checkoutMode === 'preview' && !staff && !order.paidAt)
    return Response.json({ error: 'Not paid yet' }, { status: 409 });
  const pdf = await createPdf([printableLetter(order)]);
  return new Response(new Uint8Array(Buffer.from(pdf.output('arraybuffer'))), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="brief-${order.orderNumber}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
