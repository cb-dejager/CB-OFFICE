// Server-only. Wie mag er ondertekenen, en waar betaalt hij mee?
//
// Drie lagen, in deze volgorde: Premium (onbeperkt), drie gratis per account,
// daarna tegoed. De anonieme drie tellen in de browser (zie `src/lib/sign.ts`) —
// een bewuste keuze: geen account vóór de eerste handtekening, en wie de teller
// expres leegmaakt was toch geen klant.
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { creditEntries, signatureJobs, users } from '@/db/schema';
import { hasPremium } from './premium';
import { FREE_SIGNATURES, type Quota } from './sign';

export type PaidWith = 'premium' | 'free' | 'credit';

export async function creditBalance(userId: string): Promise<number> {
  const [row] = await db
    .select({ balance: sql<number>`coalesce(sum(${creditEntries.delta}), 0)::int` })
    .from(creditEntries)
    .where(eq(creditEntries.userId, userId));
  return row?.balance ?? 0;
}

export async function signQuota(userId: string | null, isDemo?: boolean | null): Promise<Quota> {
  if (!userId) {
    // Anoniem: de client telt. De server zegt alleen hoeveel er gratis zijn.
    return { premium: false, freeLeft: FREE_SIGNATURES, credits: 0, canSign: true };
  }
  const [premium, [used], credits] = await Promise.all([
    hasPremium(userId, isDemo),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(signatureJobs)
      .where(and(eq(signatureJobs.userId, userId), eq(signatureJobs.paidWith, 'free'))),
    creditBalance(userId),
  ]);
  const freeLeft = Math.max(0, FREE_SIGNATURES - (used?.count ?? 0));
  return { premium, freeLeft, credits, canSign: premium || freeLeft > 0 || credits > 0 };
}

export type ConsumeOutcome =
  | { ok: true; paidWith: PaidWith; quota: Quota }
  | { ok: false; quota: Quota };

/**
 * Registreert één ondertekening en boekt af wat er af te boeken valt. De
 * gebruikerrij gaat op slot (`for update`), zodat twee tabbladen die tegelijk
 * op "ondertekenen" drukken niet samen de laatste credit opmaken.
 */
export async function consumeSignature(
  userId: string,
  isDemo: boolean | null | undefined,
  pages: number,
): Promise<ConsumeOutcome> {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
    const premium = await hasPremium(userId, isDemo);
    const [used] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(signatureJobs)
      .where(and(eq(signatureJobs.userId, userId), eq(signatureJobs.paidWith, 'free')));
    const [balance] = await tx
      .select({ balance: sql<number>`coalesce(sum(${creditEntries.delta}), 0)::int` })
      .from(creditEntries)
      .where(eq(creditEntries.userId, userId));
    const credits = balance?.balance ?? 0;
    const freeLeft = Math.max(0, FREE_SIGNATURES - (used?.count ?? 0));

    let paidWith: PaidWith | null = premium ? 'premium' : freeLeft > 0 ? 'free' : credits > 0 ? 'credit' : null;
    if (!paidWith) return { ok: false, quota: { premium, freeLeft, credits, canSign: false } };
    if (paidWith === 'credit') {
      await tx.insert(creditEntries).values({ userId, delta: -1, reason: 'signature' });
    }
    await tx.insert(signatureJobs).values({ userId, pages, paidWith });
    const quota: Quota = {
      premium,
      freeLeft: paidWith === 'free' ? Math.max(0, freeLeft - 1) : freeLeft,
      credits: paidWith === 'credit' ? credits - 1 : credits,
      canSign: premium || (paidWith === 'free' && freeLeft - 1 > 0) || (paidWith === 'credit' && credits - 1 > 0),
    };
    return { ok: true, paidWith, quota };
  });
}
