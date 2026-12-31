// Paperless archief: de definitieve brief van een betaalde bestelling gaat naar
// het persoonlijke archief van de afzender. Zo hoeft niemand het pdf'je zelf te
// bewaren, en staat het bij de rest van de post.
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { orders } from '@/db/schema';
import { uploadToArchive } from '@/lib/paperless';
import { createPdf } from '@/lib/printing';
import { printableLetter } from './order-label';

export type ArchiveResult = 'archived' | 'skipped' | 'unconfigured' | 'failed';

/**
 * Idempotent: `archived_at` wordt met een voorwaardelijke update geclaimd, dus
 * twee webhooks tegelijk leveren één document op. Zonder archief of zonder
 * gebruiker (gastbestelling) gebeurt er niets en blijft de bestelling intact.
 */
export async function archiveOrderLetter(orderId: string): Promise<ArchiveResult> {
  const [claim] = await db
    .update(orders)
    .set({ archivedAt: new Date() })
    .where(
      and(
        eq(orders.id, orderId),
        isNull(orders.archivedAt),
        eq(orders.checkoutMode, 'live'),
        eq(orders.status, 'paid'),
      ),
    )
    .returning();
  if (!claim) return 'skipped';
  const release = () => db.update(orders).set({ archivedAt: null }).where(eq(orders.id, orderId));
  if (!claim.userId) {
    await release();
    return 'skipped';
  }
  if (!process.env.PAPERLESS_URL || !process.env.PAPERLESS_TOKEN) {
    await release();
    return 'unconfigured';
  }
  try {
    const pdf = await createPdf([printableLetter(claim)]);
    const result = await uploadToArchive(claim.userId, {
      name: `brief-${claim.orderNumber}.pdf`,
      type: 'application/pdf',
      buffer: Buffer.from(pdf.output('arraybuffer')),
    });
    if (!result.ok) {
      await release();
      return result.reason === 'unconfigured' ? 'unconfigured' : 'failed';
    }
    return 'archived';
  } catch (error) {
    console.error('[orders] archive failed', orderId, error instanceof Error ? error.message : error);
    await release();
    return 'failed';
  }
}
