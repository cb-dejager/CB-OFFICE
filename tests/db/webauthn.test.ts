import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '@/db';
import { webauthnChallenges } from '@/db/schema';
import { consumeChallenge, storeChallenge } from '@/lib/webauthn';
import { prepareTestDatabase, truncateAll } from './support';

const future = () => new Date(Date.now() + 60_000);
const past = () => new Date(Date.now() - 60_000);

beforeAll(async () => {
  await prepareTestDatabase();
});
beforeEach(truncateAll);
afterAll(async () => {
  await pool.end();
});

describe('webauthn challenges', () => {
  it('is single use for the matching ceremony', async () => {
    await storeChallenge({
      challenge: 'challenge-register',
      kind: 'register',
      userId: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6',
      email: 'j@example.test',
      displayName: 'Jansen',
      expiresAt: future(),
    });

    const first = await consumeChallenge('challenge-register', 'register');
    expect(first?.email).toBe('j@example.test');
    expect(first?.userId).toBe('f81d4fae-7dec-11d0-a765-00a0c91e6bf6');

    // A replayed ceremony must never resolve twice.
    expect(await consumeChallenge('challenge-register', 'register')).toBeNull();
  });

  it('does not let a login ceremony consume a registration challenge', async () => {
    await storeChallenge({ challenge: 'challenge-kind', kind: 'register', expiresAt: future() });

    expect(await consumeChallenge('challenge-kind', 'login')).toBeNull();
    // The wrong-ceremony attempt must not burn the challenge either.
    expect((await consumeChallenge('challenge-kind', 'register'))?.challenge).toBe('challenge-kind');
  });

  it('refuses an expired challenge', async () => {
    await storeChallenge({ challenge: 'challenge-expired', kind: 'login', expiresAt: past() });
    expect(await consumeChallenge('challenge-expired', 'login')).toBeNull();
    // It is not deleted by the failed consume: the row survives until the next
    // storeChallenge sweeps expired entries (covered below).
    const rows = await db
      .select()
      .from(webauthnChallenges)
      .where(eq(webauthnChallenges.challenge, 'challenge-expired'));
    expect(rows).toHaveLength(1);
  });

  it('clears expired rows whenever a new challenge is stored', async () => {
    await storeChallenge({ challenge: 'stale-1', kind: 'login', expiresAt: past() });
    await storeChallenge({ challenge: 'stale-2', kind: 'login', expiresAt: past() });
    await storeChallenge({ challenge: 'fresh', kind: 'login', expiresAt: future() });

    const rows = await db.select().from(webauthnChallenges);
    expect(rows.map((row) => row.challenge)).toEqual(['fresh']);
  });
});
