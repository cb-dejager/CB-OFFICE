import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { officeOrigin } from '@/lib/configuration';
import { stripeClient } from '@/lib/payments';
import { premiumStatus, premiumUrls } from '@/lib/premium';

export const dynamic = 'force-dynamic';

/**
 * Stripe Billing Portal: opzeggen, betaalmethode wijzigen, facturen downloaden.
 * Een abonnement dat je niet zelf kunt opzeggen is geen abonnement, dus deze
 * route hoort bij de Premium-poort. Alleen voor de eigen Stripe-klant.
 */
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });
  const status = await premiumStatus(user.id, user.isDemo);
  const origin = officeOrigin();
  if (!status.customerId || !origin) {
    return NextResponse.json({ error: 'Geen abonnement om te beheren' }, { status: 404 });
  }
  try {
    const session = await stripeClient().billingPortal.sessions.create({
      customer: status.customerId,
      return_url: premiumUrls(origin).portal,
    });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('[premium] portal failed', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Beheerpagina niet beschikbaar' }, { status: 502 });
  }
}
