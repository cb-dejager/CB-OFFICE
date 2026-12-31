import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { officeOrigin } from '@/lib/configuration';
import { stripeClient } from '@/lib/payments';
import { hasPremium, premiumCheckoutReady, premiumPriceId, premiumSubscriptionParams } from '@/lib/premium';

export const dynamic = 'force-dynamic';

/**
 * Start de betaalstroom voor het Premium-abonnement (inbox + volledige scanner).
 *
 * Stripe-koppeling: het account gaat mee als `client_reference_id` én in de
 * metadata van de sessie *en* van het abonnement. De webhook
 * (`customer.subscription.created`) zet daarmee de `inboxes`-rij op actief, en
 * dat is het recht dat de scanner leest.
 */
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  if (user.isDemo) {
    return NextResponse.json({ error: 'Demo-accounts kunnen niet abonneren' }, { status: 403 });
  }
  if (await hasPremium(user.id)) {
    return NextResponse.json({ error: 'Abonnement is al actief' }, { status: 409 });
  }
  const priceId = premiumPriceId();
  const origin = officeOrigin();
  if (!premiumCheckoutReady() || !priceId || !origin) {
    return NextResponse.json({ error: 'Premium is nog niet ingesteld' }, { status: 503 });
  }

  try {
    const session = await stripeClient().checkout.sessions.create(
      premiumSubscriptionParams(user.id, user.email, origin, priceId),
    );
    if (!session.url) return NextResponse.json({ error: 'Geen betaalpagina' }, { status: 502 });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('[premium] checkout failed', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Betaalpagina niet beschikbaar' }, { status: 502 });
  }
}
