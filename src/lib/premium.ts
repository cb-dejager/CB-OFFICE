// Server-only. Premium = een actief Stripe-abonnement.
//
// Stripe is de bron van waarheid; Office bewaart het recht in de `inboxes`-rij
// (die de webhook bijwerkt op `customer.subscription.*`). Dezelfde rij regelt de
// persoonlijke klant-inbox, dus één abonnement geeft beide: de inbox én de
// volledige scanner (tot tien pagina's, server-OCR, bewaren in het archief).
//
// Wat er bewust **niet** in zit: een tweede abonnementsbegrip naast Stripe. Een
// handmatige uitzondering is een rij in `inboxes` met een abonnement-id, en dat
// is precies wat de webhook ook doet.
import type Stripe from 'stripe';
import StripeSdk from 'stripe';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { inboxes } from '@/db/schema';

/**
 * `pending` betekent: abonnement actief, klant heeft nog geen inbox-handle
 * gekozen. Dat is een betalende klant, dus premium.
 */
const ENTITLED = new Set(['active', 'pending']);

export type PremiumState = 'active' | 'pending' | 'suspended' | 'none';

export type PremiumStatus = {
  premium: boolean;
  state: PremiumState;
  /** Alleen gevuld als er een abonnement is; gebruikt voor "beheer abonnement". */
  customerId: string | null;
};

export async function premiumStatus(userId: string, isDemo?: boolean | null): Promise<PremiumStatus> {
  // Demo-accounts zijn per definitie niet premium; ze hebben ook geen Stripe-klant.
  if (isDemo) return { premium: false, state: 'none', customerId: null };
  const [row] = await db
    .select({
      status: inboxes.status,
      subscription: inboxes.stripeSubscriptionId,
      customer: inboxes.stripeCustomerId,
    })
    .from(inboxes)
    .where(eq(inboxes.userId, userId))
    .limit(1);
  if (!row?.subscription) return { premium: false, state: 'none', customerId: row?.customer ?? null };
  if (!ENTITLED.has(row.status)) {
    return { premium: false, state: 'suspended', customerId: row.customer ?? null };
  }
  return {
    premium: true,
    state: row.status === 'pending' ? 'pending' : 'active',
    customerId: row.customer ?? null,
  };
}

export async function hasPremium(userId: string, isDemo?: boolean | null): Promise<boolean> {
  return (await premiumStatus(userId, isDemo)).premium;
}

/** Prijs-id van het Premium-abonnement (Stripe Price, `recurring`). */
export function premiumPriceId(): string | null {
  const value = process.env.STRIPE_PRICE_PREMIUM?.trim();
  return value ? value : null;
}

let cached: StripeSdk | null = null;
function stripe(): StripeSdk | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  cached ??= new StripeSdk(key, { maxNetworkRetries: 1, timeout: 12000 });
  return cached;
}

/** Kan er vandaag een abonnement worden afgesloten? */
export function premiumCheckoutReady(): boolean {
  return !!(process.env.STRIPE_SECRET_KEY?.trim() && premiumPriceId());
}

export type PremiumPrice = { amount: number; currency: string; interval: string | null };

/**
 * De prijs zoals Stripe hem kent, zodat /prijzen geen verzonnen bedrag toont.
 * `null` als Stripe of de prijs niet is ingesteld — dan valt de pagina terug op
 * tekst zonder bedrag en laat de betaalstap het echte bedrag zien.
 */
export async function premiumPrice(): Promise<PremiumPrice | null> {
  const client = stripe();
  const id = premiumPriceId();
  if (!client || !id) return null;
  try {
    const price = await client.prices.retrieve(id);
    if (typeof price.unit_amount !== 'number') return null;
    return {
      amount: price.unit_amount,
      currency: price.currency.toUpperCase(),
      interval: price.recurring?.interval ?? null,
    };
  } catch (error) {
    console.error('[premium] price lookup failed', error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * Waar de betaalstroom heen en terug gaat. Puur, zodat het te testen is zonder
 * Stripe: alleen paden binnen onze eigen origin.
 */
export function premiumUrls(origin: string) {
  return {
    success: `${origin}/profiel?abonnement=actief`,
    cancel: `${origin}/prijzen`,
    portal: `${origin}/profiel`,
  };
}

/** De Checkout-parameters voor het abonnement (los van de Stripe-aanroep). */
export function premiumSubscriptionParams(
  userId: string,
  email: string,
  origin: string,
  priceId: string,
): Stripe.Checkout.SessionCreateParams {
  const urls = premiumUrls(origin);
  return {
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    customer_email: email,
    client_reference_id: userId,
    // De webhook leest `subscription.metadata.office_user_id`; zonder dit kan
    // een abonnement niet aan een account worden gekoppeld als de klant met een
    // ander e-mailadres betaalt.
    metadata: { office_user_id: userId },
    subscription_data: { metadata: { office_user_id: userId } },
    allow_promotion_codes: true,
    locale: 'nl',
    success_url: urls.success,
    cancel_url: urls.cancel,
  };
}
