import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import { inboxes } from '@/db/schema';
import { hasPremium, premiumStatus } from '@/lib/premium';
import { createUser, prepareTestDatabase, truncateAll } from './support';

beforeAll(async () => {
  await prepareTestDatabase();
}, 30000);
beforeEach(truncateAll);
afterAll(async () => {
  await pool.end();
});

async function subscribe(userId: string, values: Partial<typeof inboxes.$inferInsert>) {
  await db.insert(inboxes).values({
    userId,
    status: 'active',
    stripeSubscriptionId: 'sub_test_123',
    stripeCustomerId: 'cus_test_123',
    ...values,
  });
}

describe('who is premium', () => {
  it('is nobody without an active subscription', async () => {
    const user = await createUser();
    expect(await premiumStatus(user.id)).toEqual({ premium: false, state: 'none', customerId: null });
    expect(await hasPremium(user.id)).toBe(false);
  }, 30000);

  it('is a paying customer with an active subscription', async () => {
    const user = await createUser();
    await subscribe(user.id, {});
    expect(await premiumStatus(user.id)).toEqual({
      premium: true,
      state: 'active',
      customerId: 'cus_test_123',
    });
  }, 30000);

  it('is premium before the customer picked an inbox handle', async () => {
    const user = await createUser();
    // `pending` = betaald, maar de Stalwart-mailbox heeft nog geen handle.
    await subscribe(user.id, { status: 'pending', handle: null });
    expect(await premiumStatus(user.id)).toMatchObject({ premium: true, state: 'pending' });
  }, 30000);

  it('stops being premium when the subscription lapses', async () => {
    const user = await createUser();
    await subscribe(user.id, { status: 'suspended' });
    expect(await premiumStatus(user.id)).toEqual({
      premium: false,
      state: 'suspended',
      customerId: 'cus_test_123',
    });
    expect(await hasPremium(user.id)).toBe(false);
  }, 30000);

  it('never treats a demo account as premium, even with a subscription row', async () => {
    const user = await createUser({ isDemo: true });
    await subscribe(user.id, {});
    expect(await premiumStatus(user.id, true)).toEqual({
      premium: false,
      state: 'none',
      customerId: null,
    });
  }, 30000);

  it('keeps the Stripe customer so the subscription can be cancelled', async () => {
    const user = await createUser();
    await subscribe(user.id, { status: 'suspended', stripeSubscriptionId: 'sub_gone_1' });
    const status = await premiumStatus(user.id);
    expect(status.customerId).toBe('cus_test_123');
    expect(status.premium).toBe(false);
    // De koppeling blijft staan; een nieuwe betaling hervat hetzelfde account.
    const [row] = await db.select().from(inboxes).where(eq(inboxes.userId, user.id));
    expect(row.stripeSubscriptionId).toBe('sub_gone_1');
  }, 30000);
});
