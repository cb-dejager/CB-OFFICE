import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import { orders } from '@/db/schema';
import { ensureLabel } from '@/lib/shipping/assign';
import { validBarcode } from '@/lib/shipping/barcode';
import { createLetter, createUser, prepareTestDatabase, truncateAll } from './support';

let counter = 0;

/** Een betaalde brief zoals de webhook hem achterlaat. */
async function paidOrder(overrides: Partial<typeof orders.$inferInsert> = {}) {
  const user = await createUser();
  const letter = await createLetter(user.id);
  counter += 1;
  const [order] = await db
    .insert(orders)
    .values({
      userId: user.id,
      letterId: letter.id,
      orderNumber: `CBO-TEST${String(counter).padStart(6, '0')}`,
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

describe('barcode en label bij een betaalde bestelling', () => {
  it('geeft een poststuk één code en één label', async () => {
    const order = await paidOrder();
    const label = await ensureLabel(order.id);
    expect(label).toMatchObject({ provider: 'internal', status: 'created', error: null });
    expect(validBarcode(label!.barcode)).toBe(true);
    const [saved] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(saved.barcode).toBe(label!.barcode);
    expect(saved.labelStatus).toBe('created');
    expect(saved.label?.barcode).toBe(label!.barcode);
  });

  it('geeft bij een tweede aanroep dezelfde code', async () => {
    const order = await paidOrder();
    const first = await ensureLabel(order.id);
    const second = await ensureLabel(order.id);
    expect(second!.barcode).toBe(first!.barcode);
    const [saved] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(saved.label?.createdAt).toBe(first!.createdAt);
  });

  it('maakt geen poststuk van een simulatie', async () => {
    const order = await paidOrder({ checkoutMode: 'preview', status: 'test', paidAt: null });
    expect(await ensureLabel(order.id)).toBeNull();
    const [saved] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(saved.barcode).toBeNull();
  });

  it('raakt een label dat er al is niet opnieuw aan', async () => {
    const order = await paidOrder();
    const created = new Date().toISOString();
    await db
      .update(orders)
      .set({
        barcode: 'CB26AAAAAAAAAA0',
        label: {
          provider: 'sendcloud',
          barcode: 'CB26AAAAAAAAAA0',
          tracking: '3SXYZ123456789',
          url: 'https://panel.sendcloud.sc/api/v2/labels/1',
          trackingUrl: 'https://postnl.nl/tracktrace?b=3SXYZ123456789',
          status: 'created',
          error: null,
          createdAt: created,
        },
        labelStatus: 'created',
      })
      .where(eq(orders.id, order.id));
    const label = await ensureLabel(order.id);
    expect(label?.createdAt).toBe(created);
    expect(label?.tracking).toBe('3SXYZ123456789');
    expect(label?.provider).toBe('sendcloud');
  });
});
