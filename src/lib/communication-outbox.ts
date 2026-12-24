import { randomUUID } from "node:crypto";
import { and, asc, eq, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { communicationEmailOutbox, emailLeads, marketingCampaigns, orders, users, type CommunicationEmailPayload } from "@/db/schema";
import { sendCommunicationEmail } from "@/lib/email";
import { buildPublicAppLink, isDeliverableEmail, type CommunicationEmailKind, type EmailLocale, type MarketingTopic } from "@/lib/communication-email";
import { createMarketingEmailToken, type MarketingAudience } from "@/lib/marketing-email-tokens";
import { orderConfirmationRetryDelayMs } from "@/lib/order-confirmation-utils";
import { ProviderNotConfiguredError } from "@/lib/provider-errors";

const LEASE_DURATION_MS = 2 * 60 * 1000;
const UNCONFIGURED_RETRY_DELAY_MS = 60 * 60 * 1000;
const DEFAULT_BATCH_SIZE = 5;
const MAX_BATCH_SIZE = 25;

type DeliveryPlan =
  | {
      ready: true;
      to: string;
      locale: EmailLocale;
      name?: string | null;
      orderId?: string;
      trackingCode?: string | null;
      statusLabel?: string | null;
      orderTitle?: string | null;
      confirmationUrl?: string;
      topics?: MarketingTopic[];
      unsubscribeUrl?: string;
      campaignTitle?: string;
      campaignParagraphs?: string[];
    }
  | { ready: false; reason: string };

export interface CommunicationOutboxRun {
  claimed: number;
  sent: number;
  deferred: number;
  skipped: number;
}

function safeErrorCode(error: unknown): string {
  if (error instanceof ProviderNotConfiguredError) return "smtp_not_configured";
  if (error && typeof error === "object" && "code" in error) {
    const code = String(error.code);
    if (/^[a-z0-9_-]{1,64}$/i.test(code)) return code.toLowerCase();
  }
  return "delivery_failed";
}

function boundedBatchSize(limit: number | undefined): number {
  if (!Number.isFinite(limit)) return DEFAULT_BATCH_SIZE;
  return Math.max(1, Math.min(MAX_BATCH_SIZE, Math.trunc(limit!)));
}

function appActionUrl(path: string, params: Record<string, string>): string | null {
  const href = buildPublicAppLink(path);
  if (!href) return null;
  try {
    const url = new URL(href);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
  } catch {
    return null;
  }
}

function marketingEnabled(input: { tipsEmailsEnabled: boolean; campaignEmailsEnabled: boolean }, topic: MarketingTopic): boolean {
  return topic === "tips" ? input.tipsEmailsEnabled : input.campaignEmailsEnabled;
}

function campaignText(campaign: {
  titleNl: string;
  titleDe: string;
  paragraphsNl: string[];
  paragraphsDe: string[];
}, locale: EmailLocale): { title: string; paragraphs: string[] } | null {
  const title = locale === "de" ? campaign.titleDe : campaign.titleNl;
  const paragraphs = locale === "de" ? campaign.paragraphsDe : campaign.paragraphsNl;
  if (!title.trim() || !Array.isArray(paragraphs) || paragraphs.length === 0 ||
      paragraphs.some((paragraph) => typeof paragraph !== "string")) return null;
  return { title, paragraphs };
}

async function prepareDelivery(input: {
  kind: CommunicationEmailKind;
  userId: string | null;
  orderId: string | null;
  leadId: string | null;
  campaignId: string | null;
  locale: EmailLocale;
  payload: CommunicationEmailPayload;
}): Promise<DeliveryPlan> {
  if (input.kind === "welcome") {
    if (!input.userId) return { ready: false, reason: "account_unavailable" };
    const [account] = await db.select({ email: users.email, name: users.name })
      .from(users).where(eq(users.id, input.userId)).limit(1);
    if (!account || !isDeliverableEmail(account.email)) return { ready: false, reason: "recipient_unavailable" };
    return { ready: true, to: account.email.trim(), locale: input.locale, name: account.name };
  }

  if (input.kind === "shipment_status") {
    if (!input.orderId) return { ready: false, reason: "order_unavailable" };
    const [row] = await db.select({
      id: orders.id,
      status: orders.status,
      userId: orders.userId,
      trackingCode: orders.trackingCode,
      snapshot: orders.snapshot,
      accountEmail: users.email,
      shipmentStatusEmailsEnabled: users.shipmentStatusEmailsEnabled,
    }).from(orders)
      .leftJoin(users, eq(orders.userId, users.id))
      .where(eq(orders.id, input.orderId)).limit(1);
    if (!row || row.status !== "sent") return { ready: false, reason: "order_not_sent" };
    if (row.userId && row.shipmentStatusEmailsEnabled !== true) return { ready: false, reason: "preference_disabled" };
    const recipient = row.userId ? row.accountEmail : row.snapshot.sender.email;
    if (!isDeliverableEmail(recipient)) return { ready: false, reason: "recipient_unavailable" };
    return {
      ready: true,
      to: recipient.trim(),
      locale: input.locale,
      orderId: row.id,
      trackingCode: row.trackingCode,
      statusLabel: input.payload.statusLabel ?? null,
      orderTitle: input.payload.orderTitle ?? null,
    };
  }

  if (input.kind === "shipment_sent") {
    if (!input.orderId) return { ready: false, reason: "order_unavailable" };
    const [row] = await db.select({
      id: orders.id,
      status: orders.status,
      userId: orders.userId,
      snapshot: orders.snapshot,
      trackingCode: orders.trackingCode,
      accountEmail: users.email,
      shipmentStatusEmailsEnabled: users.shipmentStatusEmailsEnabled,
    }).from(orders)
      .leftJoin(users, eq(users.id, orders.userId))
      .where(eq(orders.id, input.orderId))
      .limit(1);
    if (!row || row.status !== "sent") return { ready: false, reason: "order_not_sent" };
    if (row.userId && row.shipmentStatusEmailsEnabled !== true) return { ready: false, reason: "preference_disabled" };

    // Signed-in purchasers receive the update at the current account address;
    // guests receive it at the validated sender address from their order snapshot.
    const recipient = row.userId ? row.accountEmail : row.snapshot.sender.email;
    if (!isDeliverableEmail(recipient)) return { ready: false, reason: "recipient_unavailable" };
    return {
      ready: true,
      to: recipient.trim(),
      locale: input.locale,
      orderId: row.id,
      trackingCode: row.trackingCode,
    };
  }

  if (input.kind === "marketing_confirmation") {
    if (!input.leadId) return { ready: false, reason: "lead_unavailable" };
    const [lead] = await db.select({
      email: emailLeads.email,
      locale: emailLeads.locale,
      tipsEmailsEnabled: emailLeads.tipsEmailsEnabled,
      campaignEmailsEnabled: emailLeads.campaignEmailsEnabled,
      confirmationRevision: emailLeads.confirmationRevision,
      confirmedAt: emailLeads.confirmedAt,
      unsubscribedAt: emailLeads.unsubscribedAt,
    }).from(emailLeads).where(eq(emailLeads.id, input.leadId)).limit(1);
    if (!lead || lead.confirmedAt || lead.unsubscribedAt) return { ready: false, reason: "consent_not_pending" };
    if (input.payload.confirmationRevision !== lead.confirmationRevision) return { ready: false, reason: "confirmation_superseded" };
    if (!isDeliverableEmail(lead.email)) return { ready: false, reason: "recipient_unavailable" };

    const token = createMarketingEmailToken({
      audience: "lead",
      id: input.leadId,
      action: "confirm",
      version: lead.confirmationRevision,
    });
    const confirmationUrl = token ? appActionUrl("/email/confirm", { token }) : null;
    if (!confirmationUrl) return { ready: false, reason: "confirmation_link_unavailable" };
    const topics: MarketingTopic[] = [];
    if (lead.tipsEmailsEnabled) topics.push("tips");
    if (lead.campaignEmailsEnabled) topics.push("campaign");
    if (!topics.length) return { ready: false, reason: "no_marketing_topics" };
    return { ready: true, to: lead.email.trim(), locale: lead.locale, confirmationUrl, topics };
  }

  const topic: MarketingTopic = input.kind === "tips" ? "tips" : "campaign";
  let audience: MarketingAudience;
  let id: string;
  let recipient: string;
  let locale: EmailLocale;

  if (input.userId) {
    const [account] = await db.select({
      id: users.id,
      email: users.email,
      preferredLocale: users.preferredLocale,
      tipsEmailsEnabled: users.tipsEmailsEnabled,
      campaignEmailsEnabled: users.campaignEmailsEnabled,
      marketingConsentAt: users.marketingConsentAt,
      marketingWithdrawnAt: users.marketingWithdrawnAt,
    }).from(users).where(eq(users.id, input.userId)).limit(1);
    if (!account || !marketingEnabled(account, topic) || !account.marketingConsentAt || account.marketingWithdrawnAt) {
      return { ready: false, reason: "marketing_consent_missing" };
    }
    audience = "user";
    id = account.id;
    recipient = account.email;
    locale = account.preferredLocale;
  } else if (input.leadId) {
    const [lead] = await db.select({
      id: emailLeads.id,
      email: emailLeads.email,
      locale: emailLeads.locale,
      tipsEmailsEnabled: emailLeads.tipsEmailsEnabled,
      campaignEmailsEnabled: emailLeads.campaignEmailsEnabled,
      confirmedAt: emailLeads.confirmedAt,
      unsubscribedAt: emailLeads.unsubscribedAt,
    }).from(emailLeads).where(eq(emailLeads.id, input.leadId)).limit(1);
    if (!lead || !lead.confirmedAt || lead.unsubscribedAt || !marketingEnabled(lead, topic)) {
      return { ready: false, reason: "marketing_consent_missing" };
    }
    // If this address later becomes an account, its account preferences become
    // the sole source of truth; never send a duplicate to both records.
    const [account] = await db.select({ id: users.id }).from(users).where(eq(users.email, lead.email)).limit(1);
    if (account) return { ready: false, reason: "account_preference_required" };
    audience = "lead";
    id = lead.id;
    recipient = lead.email;
    locale = lead.locale;
  } else {
    return { ready: false, reason: "marketing_recipient_unavailable" };
  }

  if (!isDeliverableEmail(recipient)) return { ready: false, reason: "recipient_unavailable" };
  const token = createMarketingEmailToken({ audience, id, action: "unsubscribe", topic });
  const unsubscribeUrl = token
    ? appActionUrl("/email/unsubscribe", { token, topic })
    : null;
  if (!unsubscribeUrl) return { ready: false, reason: "unsubscribe_link_unavailable" };

  if (input.kind === "tips") return { ready: true, to: recipient.trim(), locale, unsubscribeUrl };
  if (!input.campaignId) return { ready: false, reason: "campaign_content_unavailable" };
  const [campaign] = await db.select({
    titleNl: marketingCampaigns.titleNl,
    titleDe: marketingCampaigns.titleDe,
    paragraphsNl: marketingCampaigns.paragraphsNl,
    paragraphsDe: marketingCampaigns.paragraphsDe,
  }).from(marketingCampaigns).where(eq(marketingCampaigns.id, input.campaignId)).limit(1);
  const content = campaign ? campaignText(campaign, locale) : null;
  if (!content) return { ready: false, reason: "campaign_content_unavailable" };
  return {
    ready: true,
    to: recipient.trim(),
    locale,
    unsubscribeUrl,
    campaignTitle: content.title,
    campaignParagraphs: content.paragraphs,
  };
}

/**
 * Claims due messages through short compare-and-set leases, then sends outside
 * the database update. Unique event keys make each lifecycle message
 * idempotent; account/lead consent is rechecked immediately before delivery.
 */
export async function processPendingCommunicationEmails(options: { limit?: number } = {}): Promise<CommunicationOutboxRun> {
  const limit = boundedBatchSize(options.limit);
  const now = new Date();
  const eligibility = or(
    eq(communicationEmailOutbox.status, "pending"),
    and(
      eq(communicationEmailOutbox.status, "sending"),
      lte(communicationEmailOutbox.leaseExpiresAt, now),
    ),
  );
  const due = await db.select({ id: communicationEmailOutbox.id })
    .from(communicationEmailOutbox)
    .where(and(lte(communicationEmailOutbox.nextAttemptAt, now), eligibility))
    .orderBy(asc(communicationEmailOutbox.nextAttemptAt), asc(communicationEmailOutbox.createdAt))
    .limit(limit);

  const result: CommunicationOutboxRun = { claimed: 0, sent: 0, deferred: 0, skipped: 0 };
  for (const candidate of due) {
    const leaseToken = randomUUID();
    const claimedAt = new Date();
    const [message] = await db.update(communicationEmailOutbox)
      .set({
        status: "sending",
        attempts: sql`${communicationEmailOutbox.attempts} + 1`,
        leaseToken,
        leaseExpiresAt: new Date(claimedAt.getTime() + LEASE_DURATION_MS),
      })
      .where(and(
        eq(communicationEmailOutbox.id, candidate.id),
        lte(communicationEmailOutbox.nextAttemptAt, claimedAt),
        or(
          eq(communicationEmailOutbox.status, "pending"),
          and(
            eq(communicationEmailOutbox.status, "sending"),
            lte(communicationEmailOutbox.leaseExpiresAt, claimedAt),
          ),
        ),
      ))
      .returning({
        id: communicationEmailOutbox.id,
        eventKey: communicationEmailOutbox.eventKey,
        kind: communicationEmailOutbox.kind,
        userId: communicationEmailOutbox.userId,
        orderId: communicationEmailOutbox.orderId,
        leadId: communicationEmailOutbox.leadId,
        campaignId: communicationEmailOutbox.campaignId,
        locale: communicationEmailOutbox.locale,
        payload: communicationEmailOutbox.payload,
        attempts: communicationEmailOutbox.attempts,
      });
    if (!message) continue;
    result.claimed += 1;

    let plan: DeliveryPlan;
    try {
      plan = await prepareDelivery({
        kind: message.kind,
        userId: message.userId,
        orderId: message.orderId,
        leadId: message.leadId,
        campaignId: message.campaignId,
        locale: message.locale,
        payload: message.payload,
      });
    } catch {
      await deferForRetry(message.id, leaseToken, message.attempts, "delivery_data_unavailable");
      result.deferred += 1;
      continue;
    }
    if (!plan.ready) {
      await markSkipped(message.id, leaseToken, plan.reason);
      result.skipped += 1;
      continue;
    }

    try {
      const delivery = await sendCommunicationEmail({
        kind: message.kind,
        eventKey: message.eventKey,
        to: plan.to,
        locale: plan.locale,
        name: plan.name,
        orderId: plan.orderId,
        trackingCode: plan.trackingCode,
        statusLabel: plan.statusLabel,
        orderTitle: plan.orderTitle,
        confirmationUrl: plan.confirmationUrl,
        topics: plan.topics,
        unsubscribeUrl: plan.unsubscribeUrl,
        campaignTitle: plan.campaignTitle,
        campaignParagraphs: plan.campaignParagraphs,
      });
      if (delivery.demo) {
        await deferForRetry(message.id, leaseToken, message.attempts, "smtp_not_configured", UNCONFIGURED_RETRY_DELAY_MS);
        result.deferred += 1;
        continue;
      }
    } catch (error) {
      const code = safeErrorCode(error);
      await deferForRetry(message.id, leaseToken, message.attempts, code);
      console.warn("[communication email] delivery deferred", { kind: message.kind, code });
      result.deferred += 1;
      continue;
    }

    const [sent] = await db.update(communicationEmailOutbox)
      .set({
        status: "sent",
        leaseToken: null,
        leaseExpiresAt: null,
        lastError: null,
        sentAt: new Date(),
      })
      .where(and(
        eq(communicationEmailOutbox.id, message.id),
        eq(communicationEmailOutbox.leaseToken, leaseToken),
      ))
      .returning({ id: communicationEmailOutbox.id });
    if (!sent) {
      // SMTP accepted the message but this worker lost its lease. The stable
      // Message-ID helps mail clients recognize a rare recovery retry.
      console.error("[communication email] delivery lease lost after SMTP acceptance", { kind: message.kind });
      continue;
    }
    result.sent += 1;
  }
  return result;
}

async function markSkipped(id: string, leaseToken: string, reason: string): Promise<void> {
  await db.update(communicationEmailOutbox)
    .set({
      status: "skipped",
      leaseToken: null,
      leaseExpiresAt: null,
      lastError: reason.slice(0, 64),
    })
    .where(and(
      eq(communicationEmailOutbox.id, id),
      eq(communicationEmailOutbox.leaseToken, leaseToken),
    ));
}

async function deferForRetry(id: string, leaseToken: string, attempts: number, errorCode: string, delayMs = orderConfirmationRetryDelayMs(attempts)): Promise<void> {
  await db.update(communicationEmailOutbox)
    .set({
      status: "pending",
      nextAttemptAt: new Date(Date.now() + delayMs),
      leaseToken: null,
      leaseExpiresAt: null,
      lastError: errorCode.slice(0, 64),
    })
    .where(and(
      eq(communicationEmailOutbox.id, id),
      eq(communicationEmailOutbox.leaseToken, leaseToken),
    ));
}
