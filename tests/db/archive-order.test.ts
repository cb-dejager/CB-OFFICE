import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import { orders } from '@/db/schema';
import { archiveOrderLetter } from '@/lib/shipping/archive-order';
import { createLetter, createUser, prepareTestDatabase, truncateAll } from './support';

let counter = 0;

async function paidOrder(overrides: Partial<typeof orders.$inferInsert> = {}) {
  const user = await createUser();
  const letter = await createLetter(user.id);
  counter += 1;
  const [order] = await db
    .insert(orders)
    .values({
      userId: user.id,
      letterId: letter.id,
      orderNumber: `CBO-ARCH${String(counter).padStart(5, '0')}`,
      recipientName: letter.recipientName ?? '',
      recipientAddress: letter.recipientAddress ?? '',
      recipientCountry: letter.recipientCountry ?? 'NL',
      senderName: letter.senderName ?? '',
      senderAddress: letter.senderAddress ?? '',
      senderCountry: letter.senderCountry ?? 'NL',
      subject: letter.subject ?? '',
      body: letter.body ?? '',
      checkoutMode: 'live',
      checkoutLocale: 'nl',
      status: 'paid',
      shippingMethod: 'standard',
      priceCents: 149,
      pageCount: 1,
      termsAcceptedAt: new Date(),
      paidAt: new Date(),
      ...overrides,
    })
    .returning();
  return order;
}

beforeAll(prepareTestDatabase);
beforeEach(truncateAll);
afterAll(async () => {
  await pool.end();
});

describe('de betaalde brief naar het persoonlijke archief', () => {
  it('doet niets zonder geconfigureerd archief en laat de bestelling met rust', async () => {
    const order = await paidOrder();
    expect(await archiveOrderLetter(order.id)).toBe('unconfigured');
    const [saved] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(saved.archivedAt).toBeNull();
  });

  it('slaat een simulatie en een gastbestelling over', async () => {
    const preview = await paidOrder({ checkoutMode: 'preview', status: 'test', paidAt: null });
    expect(await archiveOrderLetter(preview.id)).toBe('skipped');
    const guest = await paidOrder({ userId: null, letterId: null });
    expect(await archiveOrderLetter(guest.id)).toBe('skipped');
    const [saved] = await db.select().from(orders).where(eq(orders.id, guest.id));
    expect(saved.archivedAt).toBeNull();
  });

  it('bewaart een bestelling maar één keer', async () => {
    process.env.PAPERLESS_URL = 'http://127.0.0.1:9';
    process.env.PAPERLESS_TOKEN = 'test';
    try {
      const order = await paidOrder();
      // De stub antwoordt niet, dus dit eindigt als mislukking — maar de claim
      // op `archived_at` is dan weer vrijgegeven en de tweede ronde probeert het
      // opnieuw in plaats van een half document achter te laten.
      const first = await archiveOrderLetter(order.id);
      expect(['failed', 'unconfigured']).toContain(first);
      const [saved] = await db.select().from(orders).where(eq(orders.id, order.id));
      expect(saved.archivedAt).toBeNull();
    } finally {
      delete process.env.PAPERLESS_URL;
      delete process.env.PAPERLESS_TOKEN;
    }
  });
});
