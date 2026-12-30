import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import {
  brainiMemory,
  inboxes,
  letters,
  notifications,
  orders,
  paperlessTags,
  passkeys,
  users,
} from '@/db/schema';
import { eraseAccount } from '@/lib/account-erasure';
import { createLetter, createUser, prepareTestDatabase, truncateAll, withEnv } from './support';
import { resetFakePaperless, startFakePaperless, type FakePaperless } from './fake-paperless';

let fake: FakePaperless;

beforeAll(async () => {
  await prepareTestDatabase();
  fake = await startFakePaperless();
}, 30000);

beforeEach(async () => {
  await truncateAll();
  resetFakePaperless(fake);
});
afterAll(async () => {
  await fake.close();
  await pool.end();
});

const env = () => ({ PAPERLESS_URL: fake.url, PAPERLESS_TOKEN: 'test-token' });

async function createOrder(
  userId: string,
  overrides: Partial<typeof orders.$inferInsert> = {},
): Promise<typeof orders.$inferSelect> {
  const [row] = await db
    .insert(orders)
    .values({
      userId,
      orderNumber: `CB-${crypto.randomUUID().slice(0, 8)}`,
      recipientName: 'Gemeente Voorbeeld',
      recipientAddress: 'Postbus 100\n5678 CD Voorbeeld',
      recipientCountry: 'NL',
      senderName: 'J. Jansen',
      senderAddress: 'Dorpsstraat 1\n1234 AB Amsterdam',
      senderCountry: 'NL',
      subject: 'Bezwaar tegen het besluit',
      body: 'Geachte heer, mevrouw, ik maak bezwaar.',
      status: 'sent',
      checkoutMode: 'live',
      priceCents: 149,
      sentAt: new Date('2026-03-02T10:00:00Z'),
      ...overrides,
    })
    .returning();
  return row;
}

describe('erasing an account', () => {
  it('keeps a sent order for the bookkeeping but strips every personal detail', async () => {
    const user = await createUser();
    const letter = await createLetter(user.id);
    const order = await createOrder(user.id, { letterId: letter.id, status: 'sent' });
    const number = order.orderNumber;

    const result = await eraseAccount(user.id);
    expect(result).toMatchObject({ ok: true, retainedOrders: 1, deletedOrders: 0 });

    const [kept] = await db.select().from(orders).where(eq(orders.orderNumber, number));
    expect(kept).toBeDefined();
    // De boekhouding houdt bedrag, datum, nummer en status.
    expect(kept).toMatchObject({ priceCents: 149, status: 'sent', checkoutMode: 'live' });
    expect(kept.sentAt?.toISOString()).toBe('2026-03-02T10:00:00.000Z');
    // Alles wat een persoon of een brief aanwijst is weg.
    expect(kept.recipientName).toBe('Verwijderd');
    expect(kept.recipientAddress).toBe('');
    expect(kept.senderName).toBe('Verwijderd');
    expect(kept.senderAddress).toBe('');
    expect(kept.subject).toBeNull();
    expect(kept.body).toBe('');
    expect(kept.snapshot).toBeNull();
    expect(kept.letterId).toBeNull();
    // En de order hangt niet meer aan een account.
    expect(kept.userId).toBeNull();
    expect(await db.select().from(users).where(eq(users.id, user.id))).toEqual([]);
  }, 30000);

  it('deletes unpaid and test orders instead of keeping them', async () => {
    const user = await createUser();
    await createOrder(user.id, { status: 'test', checkoutMode: 'preview' });
    await createOrder(user.id, { status: 'cancelled' });
    await createOrder(user.id, { status: 'paid' });

    const result = await eraseAccount(user.id);
    expect(result).toMatchObject({ ok: true, retainedOrders: 1, deletedOrders: 2 });
    const left = await db.select().from(orders);
    expect(left.map((row) => row.status)).toEqual(['paid']);
  }, 30000);

  it('refuses while a live order still has to be printed or paid', async () => {
    const user = await createUser();
    await createOrder(user.id, { status: 'processing', sentAt: null });
    expect(await eraseAccount(user.id)).toEqual({ ok: false, reason: 'pending-fulfilment' });
    // Niets aangetast: het account bestaat nog en de order is nog heel.
    expect(await db.select().from(users).where(eq(users.id, user.id))).toHaveLength(1);
    const [order] = await db.select().from(orders);
    expect(order.recipientName).toBe('Gemeente Voorbeeld');
  }, 30000);

  it('takes letters, inbox, passkeys, memory and notifications with it', async () => {
    const user = await createUser();
    await createLetter(user.id);
    await db.insert(inboxes).values({ userId: user.id, handle: 'jansen', status: 'active' });
    await db
      .insert(passkeys)
      .values({ id: `pk-${crypto.randomUUID()}`, userId: user.id, publicKey: 'pk', name: 'iPhone' });
    await db.insert(brainiMemory).values({ userId: user.id, about: 'kort en Zakelijk' });
    await db.insert(notifications).values({ userId: user.id, kind: 'order', payload: {} });

    expect((await eraseAccount(user.id)).ok).toBe(true);
    expect(await db.select().from(letters)).toEqual([]);
    expect(await db.select().from(inboxes)).toEqual([]);
    expect(await db.select().from(passkeys)).toEqual([]);
    expect(await db.select().from(brainiMemory)).toEqual([]);
    expect(await db.select().from(notifications)).toEqual([]);
  }, 30000);

  it('empties the Paperless archive of the user', async () => {
    const user = await createUser();
    await withEnv(env(), async () => {
      const { ensurePaperlessTag } = await import('@/lib/paperless');
      const { tagId } = await ensurePaperlessTag(user.id);
      fake.state.documents.set(5001, { id: 5001, title: 'scan', content: 'brief', tags: [tagId] });
      fake.state.documents.set(5002, { id: 5002, title: 'scan', content: 'brief', tags: [tagId] });

      const result = await eraseAccount(user.id);
      expect(result).toMatchObject({ ok: true, documents: 2, leftovers: [] });
    });
    expect([...fake.state.deleted].sort()).toEqual([5001, 5002]);
    expect(fake.state.documents.size).toBe(0);
    expect(await db.select().from(paperlessTags)).toEqual([]);
  }, 30000);

  it('leaves documents of other users alone when the archive is emptied', async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);
    await withEnv(env(), async () => {
      const { ensurePaperlessTag } = await import('@/lib/paperless');
      const mine = await ensurePaperlessTag(user.id);
      const theirs = await ensurePaperlessTag(other.id);
      fake.state.documents.set(5001, { id: 5001, title: 'scan', content: 'brief', tags: [mine.tagId] });
      fake.state.documents.set(5002, { id: 5002, title: 'scan', content: 'brief', tags: [theirs.tagId] });

      const result = await eraseAccount(user.id);
      expect(result).toMatchObject({ ok: true, documents: 1 });
    });
    expect(fake.state.deleted).toEqual([5001]);
    expect(fake.state.documents.has(5002)).toBe(true);
  }, 30000);

  it('still deletes the account when Paperless cannot be reached, and reports the leftovers', async () => {
    const user = await createUser();
    await withEnv(env(), async () => {
      const { ensurePaperlessTag } = await import('@/lib/paperless');
      const { tagId } = await ensurePaperlessTag(user.id);
      fake.state.documents.set(5001, { id: 5001, title: 'scan', content: 'brief', tags: [tagId] });
    });
    const result = await withEnv({ PAPERLESS_URL: 'http://127.0.0.1:9', PAPERLESS_TOKEN: 'x' }, () =>
      eraseAccount(user.id),
    );
    // Het account en de gegevens zijn weg; de tag waarmee een beheerder het
    // achtergebleven document kan vinden wordt gemeld.
    expect(result).toMatchObject({ ok: true, documents: 0, leftoverTag: expect.stringContaining('office-') });
    expect(fake.state.documents.has(5001)).toBe(true);
    expect(await db.select().from(users).where(eq(users.id, user.id))).toEqual([]);
  }, 30000);
});
