// Server-only. Tegoed voor "pdf ondertekenen": een losse aankoop (Stripe
// Checkout in `mode: payment`) die in `credit_entries` wordt bijgeschreven.
//
// Waarom een ledger en geen saldo-kolom: elke bijschrijving moet te herleiden
// zijn tot een betaling en elke afschrijving tot een ondertekening, en de
// webhook moet idempotent zijn. Dat laatste regelt de unieke index
// (user_id, stripe_session_id): een tweede bezorging van hetzelfde event doet
// niets.
import type Stripe from 'stripe';
import { db } from '@/db';
import { creditEntries } from '@/db/schema';

// `payments.ts` importeert `creditPurchase` uit dit bestand (de webhook). Een
// dynamische import andersom houdt die kring bij het laden dicht.
async function stripe() {
  const { stripeClient } = await import('./payments');
  return stripeClient();
}

const DEFAULT_PACK = 10;

/** Het Stripe Price-id van een teegoed-pack. Leeg = niets te koop. */
export function creditsPriceId() {
  return process.env.STRIPE_PRICE_CREDITS?.trim() || null;
}

/** Hoeveel ondertekeningen één pack geeft (standaard 10). */
export function creditsPerPack() {
  const raw = Number(process.env.STRIPE_CREDITS_PER_PACK);
  return Number.isInteger(raw) && raw > 0 && raw <= 1000 ? raw : DEFAULT_PACK;
}

export function creditsCheckoutReady() {
  return !!process.env.STRIPE_SECRET_KEY?.trim() && !!creditsPriceId();
}

export type CreditPrice = { amount: number; currency: string; count: number };

/** Wat het pack kost, uit Stripe zelf — nooit een verzonnen bedrag. */
export async function creditsPrice(): Promise<CreditPrice | null> {
  const priceId = creditsPriceId();
  if (!priceId || !process.env.STRIPE_SECRET_KEY?.trim()) return null;
  try {
    const price = await (await stripe()).prices.retrieve(priceId);
    if (!price.unit_amount) return null;
    return {
      amount: price.unit_amount,
      currency: price.currency.toUpperCase(),
      count: creditsPerPack(),
    };
  } catch (error) {
    console.error('[credits] price lookup failed', error instanceof Error ? error.message : error);
    return null;
  }
}

export function creditUrls(origin: string) {
  return {
    success: `${origin}/pdf-ondertekenen?tegoed=actief`,
    cancel: `${origin}/pdf-ondertekenen`,
  };
}

export function creditCheckoutParams(
  userId: string,
  email: string,
  origin: string,
  priceId: string,
  count = creditsPerPack(),
): Stripe.Checkout.SessionCreateParams {
  const urls = creditUrls(origin);
  return {
    mode: 'payment',
    line_items: [{ price: priceId, quantity: 1 }],
    customer_email: email,
    client_reference_id: userId,
    // `kind` onderscheidt dit van een briefbestelling in dezelfde webhook.
    metadata: { kind: 'credits', office_user_id: userId, credits: String(count) },
    allow_promotion_codes: true,
    locale: 'nl',
    success_url: urls.success,
    cancel_url: urls.cancel,
  };
}

/**
 * Schrijft de aankoop bij. Idempotent op de Stripe-sessie, en alleen als Stripe
 * de sessie als betaald meldt — een openstaande of mislukte betaling geeft geen
 * tegoed.
 */
export async function creditPurchase(session: {
  id: string;
  client_reference_id?: string | null;
  metadata?: Record<string, string> | null;
  payment_status?: string | null;
}): Promise<number> {
  if (session.payment_status && session.payment_status !== 'paid') return 0;
  const userId = session.metadata?.office_user_id || session.client_reference_id;
  const credits = Number(session.metadata?.credits);
  if (!userId || !Number.isInteger(credits) || credits <= 0 || credits > 1000) return 0;
  const inserted = await db
    .insert(creditEntries)
    .values({ userId, delta: credits, reason: 'purchase', stripeSessionId: session.id })
    .onConflictDoNothing()
    .returning({ id: creditEntries.id });
  return inserted.length ? credits : 0;
}
