import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { creditsCheckoutReady, creditsPrice } from '@/lib/credits';
import { signQuota } from '@/lib/sign-quota';

export const dynamic = 'force-dynamic';

/**
 * Wat mag deze bezoeker nog? Eén bron voor de teller, de knoppen en het aanbod.
 * De prijs van een teegoed-pack komt uit Stripe; is die niet ingesteld, dan
 * blijft het pack onzichtbaar in plaats van dat we een bedrag verzinnen.
 */
export async function GET() {
  const user = await getCurrentUser();
  const quota = await signQuota(user?.id ?? null, user?.isDemo);
  const headers = { 'Cache-Control': 'private, no-store' };
  if (quota.premium) return NextResponse.json({ quota }, { headers });
  const pack = await creditsPrice();
  return NextResponse.json(
    { quota, pack, checkoutReady: creditsCheckoutReady() },
    { headers },
  );
}
