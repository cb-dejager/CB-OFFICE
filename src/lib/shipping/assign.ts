// Eén poststuk, één code, één label. Deze functie is de enige plek die een
// barcode uitgeeft, zodat een tweede aanroep (webhook nog eens, printkamer die
// ververst) nooit een tweede code maakt.
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { orders } from '@/db/schema';
import { barcodeFor } from './barcode';
import { createLabel, type LabelRecord } from './labels';

export async function ensureLabel(orderId: string): Promise<LabelRecord | null> {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return null;
  // Een testorder in de simulatiemodus is geen poststuk.
  if (order.checkoutMode === 'preview') return null;
  if (order.labelStatus === 'created' && order.label) return order.label;
  let barcode = order.barcode;
  if (!barcode) {
    const candidate = barcodeFor(order.orderNumber, order.createdAt);
    const [saved] = await db
      .update(orders)
      .set({ barcode: candidate, updatedAt: new Date() })
      .where(and(eq(orders.id, orderId), isNull(orders.barcode)))
      .returning({ barcode: orders.barcode });
    if (saved?.barcode) barcode = saved.barcode;
    else {
      // Een andere aanvraag was ons net voor; gebruik die code.
      const [again] = await db
        .select({ barcode: orders.barcode })
        .from(orders)
        .where(eq(orders.id, orderId));
      barcode = again?.barcode || candidate;
    }
  }
  const label = await createLabel({ ...order, barcode });
  await db
    .update(orders)
    .set({
      label,
      labelStatus: label.status,
      // Track & trace komt vanaf nu van de vervoerder; de printkamer hoeft hem
      // niet meer over te typen.
      trackingCode: order.trackingCode || label.tracking,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, orderId));
  return label;
}
