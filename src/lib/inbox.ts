// Server-only. Klant-inboxen: Stripe-abonnement → entitlement → Stalwart-mailbox.
//
// Flow:
//   1. Stripe stuurt customer.subscription.created/updated/deleted naar
//      /api/stripe/webhook → syncSubscriptionEntitlement() werkt de
//      inboxes-rij bij (actief → 'pending' tot de klant een handle kiest;
//      verlopen → 'suspended', mailbox blijft bestaan).
//   2. De klant kiest in /profiel een handle (a-z0-9, max 6 tekens) →
//      POST /api/inbox → claimInbox() maakt de Stalwart-mailbox aan en
//      zet de status op 'active'.
//
// Stripe is de bron van waarheid voor "wie is betalend"; Office bewaart
// alleen de abonnementskoppeling en de gekozen handle.
import type Stripe from 'stripe';
import StripeSdk from 'stripe';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { inboxes, users } from '@/db/schema';
import { createInbox, stalwartConfig, stalwartConfigured } from './stalwart';

// Eigen Stripe-client (vermijden van een import-cyclus met payments.ts).
let stripe: StripeSdk | null = null;
function inboxStripeClient(): StripeSdk {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error('STRIPE_SECRET_KEY is not configured');
  stripe ??= new StripeSdk(key, { maxNetworkRetries: 1, timeout: 12000 });
  return stripe;
}

const HANDLE_RE = /^[a-z0-9]{1,6}$/;
const RESERVED = new Set([
  'post', 'postmaster', 'admin', 'abuse', 'hostmaster', 'webmaster', 'security',
  'legal', 'support', 'info', 'mail', 'office', 'noreply', 'no-reply', 'privacy',
  'invoice', 'invoices', 'billing', 'jobs', 'help', 'klanten', 'service', 'smtp',
  'imap', 'pop3', 'webmail', 'watchdog', 'wachtkamer', 'print', 'printkamer',
]);
export type HandleVerdict = 'ok' | 'invalid' | 'reserved';

export function validateHandle(raw: string): { handle: string; verdict: HandleVerdict } {
  const handle = raw.trim().toLowerCase();
  if (!HANDLE_RE.test(handle)) return { handle, verdict: 'invalid' };
  if (RESERVED.has(handle)) return { handle, verdict: 'reserved' };
  return { handle, verdict: 'ok' };
}

export async function getMyInbox(userId: string) {
  const configured = stalwartConfigured();
  const [row] = await db.select().from(inboxes).where(eq(inboxes.userId, userId)).limit(1);
  if (!row) return { configured, status: 'none' as const };
  return {
    configured,
    status: row.status,
    handle: row.handle,
    email: row.handle && row.domain ? `${row.handle}@${row.domain}` : null,
  };
}

const ENTITLED = new Set(['active', 'trialing']);

async function findUserForSubscription(subscription: Stripe.Subscription): Promise<string | null> {
  const fromMeta = subscription.metadata?.office_user_id;
  if (fromMeta) return fromMeta;
  const customerId =
    typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id;
  if (!customerId) return null;
  try {
    const customer = await inboxStripeClient().customers.retrieve(customerId);
    if (customer.deleted) return null;
    const email = 'email' in customer ? customer.email?.trim().toLowerCase() : null;
    if (!email) return null;
    const [row] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    return row?.id ?? null;
  } catch (error) {
    console.error('inbox-entitlement: customer lookup failed', error);
    return null;
  }
}

/**
 * Synchroniseer de inbox-rij met Stripe. Alleen de entitlement wordt
 * bijgewerkt; de mailbox zelf wordt pas bij de handle-keuze aangemaakt.
 * Onbekende klant = ack (geen retry zinvol). DB-fouten = throw (Stripe retried).
 */
export async function syncSubscriptionEntitlement(
  subscription: Stripe.Subscription,
): Promise<'active' | 'suspended' | 'unknown-user'> {
  const userId = await findUserForSubscription(subscription);
  if (!userId) {
    console.error('inbox-entitlement: no Office user for subscription', subscription.id);
    return 'unknown-user';
  }
  const customerId =
    typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id;
  const entitled = ENTITLED.has(subscription.status);
  const now = new Date();
  const cfg = stalwartConfig();
  const domain = cfg?.domain ?? '';

  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(inboxes)
      .where(eq(inboxes.stripeSubscriptionId, subscription.id))
      .limit(1);
    const [byUser] = row
      ? []
      : await tx.select().from(inboxes).where(eq(inboxes.userId, userId)).limit(1);
    const existing = row ?? byUser;
    if (entitled) {
      if (existing) {
        await tx
          .update(inboxes)
          .set({
            stripeSubscriptionId: subscription.id,
            stripeCustomerId: customerId ?? existing.stripeCustomerId,
            domain: domain || existing.domain,
            status: existing.handle ? 'active' : 'pending',
            updatedAt: now,
          })
          .where(eq(inboxes.id, existing.id));
      } else {
        await tx.insert(inboxes).values({
          userId,
          status: 'pending',
          domain,
          stripeCustomerId: customerId ?? null,
          stripeSubscriptionId: subscription.id,
        });
      }
    } else if (existing) {
      await tx.update(inboxes).set({ status: 'suspended', updatedAt: now }).where(eq(inboxes.id, existing.id));
    }
  });
  return entitled ? 'active' : 'suspended';
}

export type ClaimResult =
  | { ok: true; email: string }
  | { ok: false; error: 'invalid' | 'reserved' | 'taken' | 'not-entitled' | 'suspended' | 'already-active' | 'unconfigured' | 'upstream' };

/** Klant kiest en activeert zijn handle; Office maakt de Stalwart-mailbox aan. */
export async function claimInbox(userId: string, rawHandle: string, displayName: string): Promise<ClaimResult> {
  const { handle, verdict } = validateHandle(rawHandle);
  if (verdict === 'invalid') return { ok: false, error: 'invalid' };
  if (verdict === 'reserved') return { ok: false, error: 'reserved' };

  const cfg = stalwartConfig();
  if (!cfg) return { ok: false, error: 'unconfigured' };

  const [row] = await db.select().from(inboxes).where(eq(inboxes.userId, userId)).limit(1);
  if (!row) return { ok: false, error: 'not-entitled' };
  if (row.status === 'suspended') return { ok: false, error: 'suspended' };
  if (row.status === 'active' && row.handle === handle) {
    return { ok: true, email: `${handle}@${row.domain ?? cfg.domain}` };
  }
  if (row.status === 'active') return { ok: false, error: 'already-active' };

  // Reserveer de handle atomair vóór de Stalwart-aanroep. De unieke index op
  // inboxes.handle beslist welke klant wint; een pre-check met SELECT is geen
  // slot en liet twee gelijktijdige claims beide bij Stalwart aankomen.
  // Een al eerder gereserveerde pending-rij met dezelfde handle (na een
  // mislukte vorige poging) mag gewoon opnieuw geprobeerd worden.
  if (row.handle !== handle) {
    try {
      const reserved = await db
        .update(inboxes)
        .set({ handle, domain: cfg.domain, updatedAt: new Date() })
        .where(and(eq(inboxes.id, row.id), eq(inboxes.status, 'pending')))
        .returning({ id: inboxes.id });
      if (reserved.length === 0) return { ok: false, error: 'suspended' };
    } catch (error) {
      if (isUniqueViolation(error)) return { ok: false, error: 'taken' };
      throw error;
    }
  }

  let created: { email: string; stalwartId: number | null };
  try {
    created = await createInbox(handle, displayName);
  } catch (error) {
    console.error('inbox-claim: stalwart create failed', error);
    // Laat de handle weer vrij zodat een nieuwe poging of een andere klant kan kiezen.
    await db
      .update(inboxes)
      .set({ handle: null, updatedAt: new Date() })
      .where(and(eq(inboxes.id, row.id), eq(inboxes.handle, handle), eq(inboxes.status, 'pending')))
      .catch((releaseError) => console.error('inbox-claim: handle release failed', releaseError));
    return { ok: false, error: 'upstream' };
  }
  await db
    .update(inboxes)
    .set({ stalwartId: created.stalwartId, status: 'active', updatedAt: new Date() })
    .where(eq(inboxes.id, row.id));
  return { ok: true, email: created.email };
}

/** Postgres unique_violation (23505), ook wanneer drizzle het in `cause` verpakt. */
function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    if (typeof e === 'object' && 'code' in e && (e as { code?: unknown }).code === '23505') return true;
    e = typeof e === 'object' && e !== null && 'cause' in e ? (e as { cause?: unknown }).cause : undefined;
  }
  return false;
}
