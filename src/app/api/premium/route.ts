import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { premiumCheckoutReady, premiumPrice, premiumStatus } from '@/lib/premium';

export const dynamic = 'force-dynamic';

/**
 * Status van het abonnement voor de ingelogde gebruiker. De prijs komt uit
 * Stripe zelf (zie `premiumPrice`), zodat /prijzen en de paywall hetzelfde
 * bedrag tonen als de betaalstap.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    const price = await premiumPrice();
    return NextResponse.json({
      premium: false,
      state: 'none',
      price,
      checkoutReady: premiumCheckoutReady(),
    });
  }
  const status = await premiumStatus(user.id, user.isDemo);
  const price = status.premium ? null : await premiumPrice();
  return NextResponse.json({
    premium: status.premium,
    state: status.state,
    price,
    checkoutReady: premiumCheckoutReady(),
    // Een abonnement opzeggen kan alleen als we de Stripe-klant kennen.
    canManage: !!status.customerId,
  });
}
