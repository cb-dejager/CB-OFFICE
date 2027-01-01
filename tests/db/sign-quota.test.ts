import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import { creditEntries, inboxes } from '@/db/schema';
import { creditPurchase } from '@/lib/credits';
import { consumeSignature, creditBalance, signQuota } from '@/lib/sign-quota';
import { FREE_SIGNATURES } from '@/lib/sign';
import { createUser, prepareTestDatabase, truncateAll } from './support';

beforeAll(async () => {
  await prepareTestDatabase();
}, 30000);
beforeEach(truncateAll);
afterAll(async () => {
  await pool.end();
});

async function subscribe(userId: string) {
  await db.insert(inboxes).values({
    userId,
    status: 'active',
    domain: 'example.test',
    handle: null,
    stripeSubscriptionId: 'sub_credits_1',
    stripeCustomerId: 'cus_credits_1',
  });
}

describe('wie mag ondertekenen', () => {
  it('geeft anoniem drie gratis en laat de client tellen', async () => {
    expect(await signQuota(null)).toEqual({
      premium: false,
      freeLeft: FREE_SIGNATURES,
      credits: 0,
      canSign: true,
    });
  }, 30000);

  it('laat een account drie keer gratis ondertekenen, daarna niet meer', async () => {
    const user = await createUser();
    for (let i = 0; i < FREE_SIGNATURES; i++) {
      const outcome = await consumeSignature(user.id, false, 2);
      expect(outcome.ok).toBe(true);
      if (outcome.ok) expect(outcome.paidWith).toBe('free');
    }
    const [fourth, quota] = await Promise.all([
      consumeSignature(user.id, false, 1),
      signQuota(user.id, false),
    ]);
    expect(fourth.ok).toBe(false);
    expect(quota).toMatchObject({ freeLeft: 0, credits: 0, canSign: false, premium: false });
  }, 30000);

  it('laat Premium onbeperkt ondertekenen, zonder gratis tegoed te gebruiken', async () => {
    const user = await createUser();
    await subscribe(user.id);
    for (let i = 0; i < FREE_SIGNATURES + 2; i++) {
      const outcome = await consumeSignature(user.id, false, 1);
      expect(outcome.ok).toBe(true);
      if (outcome.ok) expect(outcome.paidWith).toBe('premium');
    }
    expect(await signQuota(user.id, false)).toMatchObject({ premium: true, freeLeft: FREE_SIGNATURES });
  }, 30000);

  it('boekt pas een credit af als de drie gratis op zijn', async () => {
    const user = await createUser();
    await db.insert(creditEntries).values({ userId: user.id, delta: 2, reason: 'grant' });
    for (let i = 0; i < FREE_SIGNATURES; i++) await consumeSignature(user.id, false, 1);
    const paid = await consumeSignature(user.id, false, 1);
    expect(paid.ok && paid.paidWith).toBe('credit');
    expect(await creditBalance(user.id)).toBe(1);
    expect(await signQuota(user.id, false)).toMatchObject({ credits: 1, freeLeft: 0, canSign: true });
  }, 30000);

  it('weigert een demo-account nooit stilzwijgend premium te geven', async () => {
    const user = await createUser({ isDemo: true });
    await subscribe(user.id);
    const outcome = await consumeSignature(user.id, true, 1);
    expect(outcome.ok && outcome.paidWith).toBe('free');
  }, 30000);
});

describe('tegoed kopen', () => {
  it('schrijft een betaalde sessie één keer bij, ook bij een tweede bezorging', async () => {
    const user = await createUser();
    const session = {
      id: 'cs_test_credits_1',
      client_reference_id: user.id,
      metadata: { kind: 'credits', office_user_id: user.id, credits: '10' },
      payment_status: 'paid',
    };
    expect(await creditPurchase(session)).toBe(10);
    expect(await creditPurchase(session)).toBe(0);
    expect(await creditBalance(user.id)).toBe(10);
    const rows = await db.select().from(creditEntries).where(eq(creditEntries.userId, user.id));
    expect(rows).toHaveLength(1);
  }, 30000);

  it('geeft geen tegoed voor een onbetaalde of mislukte sessie', async () => {
    const user = await createUser();
    expect(
      await creditPurchase({
        id: 'cs_test_credits_2',
        client_reference_id: user.id,
        metadata: { kind: 'credits', office_user_id: user.id, credits: '10' },
        payment_status: 'unpaid',
      }),
    ).toBe(0);
    expect(await creditBalance(user.id)).toBe(0);
  }, 30000);

  it('negeert een sessie zonder bruikbaar aantal of account', async () => {
    const user = await createUser();
    expect(
      await creditPurchase({ id: 'cs_x', client_reference_id: null, metadata: { credits: '10' } }),
    ).toBe(0);
    expect(
      await creditPurchase({
        id: 'cs_y',
        client_reference_id: user.id,
        metadata: { credits: 'duizend' },
      }),
    ).toBe(0);
  }, 30000);
});
