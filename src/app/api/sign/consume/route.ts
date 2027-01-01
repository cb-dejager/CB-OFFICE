import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { readJsonBody } from '@/lib/request-body';
import { consumeSignature, signQuota } from '@/lib/sign-quota';

export const dynamic = 'force-dynamic';

/**
 * Eén ondertekening afboeken. De pdf zelf wordt in de browser gemaakt — hier
 * staat alleen de teller, zodat de grens niet in de client te verzetten is.
 *
 * 402 betekent: klaar met gratis, nu tegoed of abonnement. De client toont dan
 * de twee knoppen en maakt niets.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    // Anoniem telt de browser; de server hoeft hier niets te weten.
    return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  }
  const body = (await readJsonBody(req, 2_000)) as { pages?: unknown } | null;
  const pages = Number(body?.pages);
  const outcome = await consumeSignature(
    user.id,
    user.isDemo,
    Number.isInteger(pages) && pages > 0 && pages <= 500 ? pages : 1,
  );
  if (!outcome.ok) {
    return NextResponse.json({ error: 'Geen tegoed', quota: outcome.quota }, { status: 402 });
  }
  return NextResponse.json({
    ok: true,
    paidWith: outcome.paidWith,
    // Gratis exemplaren dragen onze voetregel; betaald is schoon.
    watermark: outcome.paidWith === 'free',
    quota: outcome.quota,
  });
}

/** Alleen lezen: handig na een betaling, zonder de client te laten gokken. */
export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json(
    { quota: await signQuota(user?.id ?? null, user?.isDemo) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
