import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { officeOrigin } from '@/lib/configuration';
import {
  creditCheckoutParams,
  creditsCheckoutReady,
  creditsPerPack,
  creditsPriceId,
} from '@/lib/credits';
import { stripeClient } from '@/lib/payments';

export const dynamic = 'force-dynamic';

/** Koop een teegoed-pack (losse betaling, geen abonnement). */
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  if (user.isDemo) {
    return NextResponse.json({ error: 'Demo-accounts kunnen niets kopen' }, { status: 403 });
  }
  const priceId = creditsPriceId();
  const origin = officeOrigin();
  if (!creditsCheckoutReady() || !priceId || !origin) {
    return NextResponse.json({ error: 'Tegoed is nog niet ingesteld' }, { status: 503 });
  }
  try {
    const session = await stripeClient().checkout.sessions.create(
      creditCheckoutParams(user.id, user.email, origin, priceId, creditsPerPack()),
    );
    if (!session.url) return NextResponse.json({ error: 'Geen betaalpagina' }, { status: 502 });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('[credits] checkout failed', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Betaalpagina niet beschikbaar' }, { status: 502 });
  }
}
