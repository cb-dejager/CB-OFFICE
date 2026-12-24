import {
  char,
  boolean,
  check,
  date,
  index,
  uniqueIndex,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
  customType,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { DeadlineHint, ReminderDays } from "@/lib/agenda/types";
import type { PortalApplicationStatus, PortalApplicationType } from "@/lib/portal/model";
import type { RecipientType } from "@/lib/mail/letter";
import type { MailStatus } from "@/lib/mail/status";
import type {
  FormFieldDto,
  OrderSnapshot,
  ProblemReportContext,
  ProfileReferenceDto,
} from "@/lib/types";

/** PostgreSQL bytea for the bounded problem-report attachment (never a public URL). */
const bytea = customType<{ data: Buffer; driverParameter: Buffer; dbData: Buffer }>({
  dataType: () => "bytea",
});

/**
 * PostAI database schema (PostgreSQL via Drizzle ORM).
 * Apply reviewed, version-controlled changes with: npm run db:migrate
 * Never use drizzle-kit push against production.
 */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  plan: varchar("plan", { length: 20 }).notNull().default("free"),
  freeEmailsUsed: integer("free_emails_used").notNull().default(0),
  emailCredits: integer("email_credits").notNull().default(0),
  shipmentStatusEmailsEnabled: boolean("shipment_status_emails_enabled").notNull().default(true),
  tipsEmailsEnabled: boolean("tips_emails_enabled").notNull().default(false),
  campaignEmailsEnabled: boolean("campaign_emails_enabled").notNull().default(false),
  /** Optimistic concurrency guard so stale preference forms cannot undo an unsubscribe. */
  marketingPreferencesRevision: integer("marketing_preferences_revision").notNull().default(1),
  preferredLocale: varchar("preferred_locale", { length: 2 }).$type<"nl" | "de">().notNull().default("nl"),
  marketingConsentAt: timestamp("marketing_consent_at", { withTimezone: true }),
  marketingWithdrawnAt: timestamp("marketing_withdrawn_at", { withTimezone: true }),
  /** OAuth providers: subject id as returned by Google / Apple (nullable). */
  googleId: varchar("google_id", { length: 255 }).unique(),
  appleId: varchar("apple_id", { length: 255 }).unique(),
  stripeSubscriptionId: varchar("stripe_subscription_id", {
    length: 255,
  }).unique(),
  subscriptionStatus: varchar("subscription_status", { length: 40 }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}, (table) => [
  check("users_marketing_preferences_revision_check", sql`${table.marketingPreferencesRevision} BETWEEN 1 AND 2147483647`),
]);

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 hash of the random session token (the raw token only lives in the cookie). */
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

/** Admin authentication is separate from customer accounts. Only keyed token hashes are stored. */
export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("admin_sessions_expiry_idx").on(table.expiresAt)],
);

export const letters = pgTable(
  "letters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    sourceKind: varchar("source_kind", { length: 10 })
      .notNull()
      .default("none"),
    sourceFileName: varchar("source_file_name", { length: 255 }),
    extraInstruction: text("extra_instruction").notNull().default(""),
    recipientName: varchar("recipient_name", { length: 200 })
      .notNull()
      .default(""),
    recipientLine1: varchar("recipient_line1", { length: 200 })
      .notNull()
      .default(""),
    recipientLine2: varchar("recipient_line2", { length: 200 })
      .notNull()
      .default(""),
    reference: varchar("reference", { length: 200 }).notNull().default(""),
    subject: varchar("subject", { length: 300 }).notNull().default(""),
    body: text("body").notNull().default(""),
    summary: text("summary").notNull().default(""),
    deadlineHint: jsonb("deadline_hint").$type<DeadlineHint>(),
    /** 'letter' = answered letter, 'form' = filled-in scanned paper form. */
    kind: varchar("kind", { length: 10 }).notNull().default("letter"),
    formFields: jsonb("form_fields").$type<FormFieldDto[]>(),
    formImageBase64: text("form_image_base64"),
    recipientEmail: varchar("recipient_email", { length: 255 })
      .notNull()
      .default(""),
    senderProfileId: uuid("sender_profile_id").references(
      () => clientProfiles.id,
      { onDelete: "set null" },
    ),
    // If the client was deleted, don't silently switch to the personal signature.
    usesClientProfile: boolean("uses_client_profile").notNull().default(false),
    status: varchar("status", { length: 20 }).notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("letters_user_id_idx").on(table.userId),
    index("letters_profile_idx").on(table.senderProfileId),
  ],
);

/** Confirmed dates are private to the workspace and never part of a print snapshot. */
export const deadlines = pgTable(
  "deadlines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    letterId: uuid("letter_id").references(() => letters.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 180 }).notNull(),
    dueOn: date("due_on", { mode: "string" }).notNull(),
    remindDays: integer("remind_days").$type<ReminderDays>(),
    note: text("note").notNull().default(""),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    revision: integer("revision").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("deadlines_user_due_idx").on(table.userId, table.dueOn),
    index("deadlines_letter_idx").on(table.letterId),
  ],
);
export type DeadlineRow = typeof deadlines.$inferSelect;

/** AES-256-GCM encrypted private source PDFs; never used for fulfilment without a separately approved print artifact. */
export const uploadedLetterDrafts = pgTable("uploaded_letter_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  filename: varchar("filename", { length: 180 }).notNull(),
  pdfData: bytea("pdf_data").notNull(),
  pdfSize: integer("pdf_size").notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  pageCount: integer("page_count").notNull(),
  senderAddress: text("sender_address").notNull().default(""),
  recipientAddress: text("recipient_address").notNull().default(""),
  revision: integer("revision").notNull().default(1),
  sourceReviewedAt: timestamp("source_reviewed_at", { withTimezone: true }),
  sourceReviewedRevision: integer("source_reviewed_revision"),
  sourceReviewedSha256: varchar("source_reviewed_sha256", { length: 64 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("uploaded_letter_drafts_user_idx").on(table.userId)]);

/** Short-lived, capability-secured guest checkout sessions. Only the SHA-256 of the cookie token is stored. */
export const guestOrderSessions = pgTable("guest_order_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  /** Stable retry key version; increment only after Stripe confirms the prior Checkout Session expired. */
  checkoutAttempt: integer("checkout_attempt").notNull().default(1),
  claimedByUserId: uuid("claimed_by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("guest_order_sessions_expiry_idx").on(table.expiresAt)]);

/** Encrypted temporary data for an unauthenticated customer; never exposed by a public route without its HttpOnly session. */
export const guestOrderDrafts = pgTable("guest_order_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  guestSessionId: uuid("guest_session_id").notNull().unique().references(() => guestOrderSessions.id, { onDelete: "cascade" }),
  filename: varchar("filename", { length: 180 }).notNull(),
  pdfData: bytea("pdf_data").notNull(),
  pdfSize: integer("pdf_size").notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  pageCount: integer("page_count").notNull(),
  /** AES-GCM envelope containing guest email, sender/recipient, and review state. */
  encryptedData: text("encrypted_data").notNull(),
  revision: integer("revision").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("guest_order_drafts_expiry_idx").on(table.createdAt)]);

/** Historical source snapshot only; never a print approval or paid-order artifact. */
export const uploadedLetterSnapshots = pgTable("uploaded_letter_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  draftId: uuid("draft_id").notNull().references(() => uploadedLetterDrafts.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  sourceSha256: varchar("source_sha256", { length: 64 }).notNull(),
  senderAddress: text("sender_address").notNull(),
  recipientAddress: text("recipient_address").notNull(),
  sourceReviewedAt: timestamp("source_reviewed_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("uploaded_letter_snapshots_draft_revision_idx").on(table.draftId, table.revision)]);

/** AES-256-GCM encrypted, replaceable experimental PDF. Never use for orders or fulfilment. */
export const uploadedLetterPreviews = pgTable("uploaded_letter_previews", {
  id: uuid("id").primaryKey().defaultRandom(),
  draftId: uuid("draft_id").notNull().references(() => uploadedLetterDrafts.id, { onDelete: "cascade" }),
  snapshotId: uuid("snapshot_id").notNull().references(() => uploadedLetterSnapshots.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  pdfData: bytea("pdf_data").notNull(),
  pdfSize: integer("pdf_size").notNull(),
  pageCount: integer("page_count").notNull(),
  /** User-reported preliminary preview review only, NOT final print approval. */
  reviewAcknowledgedAt: timestamp("review_acknowledged_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("uploaded_letter_previews_draft_idx").on(table.draftId)]);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 200 }).notNull(),
    line1: varchar("line1", { length: 200 }).notNull(),
    line2: varchar("line2", { length: 200 }).notNull().default(""),
    country: varchar("country", { length: 2 }).notNull().default("DE"),
    category: varchar("category", { length: 30 }).notNull().default("other"),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("contacts_user_id_idx").on(table.userId)],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    guestSessionId: uuid("guest_session_id").references(() => guestOrderSessions.id, { onDelete: "restrict" }),
    letterId: uuid("letter_id").references(() => letters.id, {
      onDelete: "set null",
    }),
    shippingMethod: varchar("shipping_method", { length: 20 }).notNull(),
    carrier: varchar("carrier", { length: 20 }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("EUR"),
    /** pending_payment | paid | sent | cancelled | failed */
    status: varchar("status", { length: 20 })
      .notNull()
      .default("pending_payment"),
    paymentMethod: varchar("payment_method", { length: 40 }),
    stripeSessionId: varchar("stripe_session_id", { length: 255 }).unique(),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
    termsVersion: varchar("terms_version", { length: 40 }),
    /** Immutable copy of sender, recipient and letter text at the moment of purchase. */
    snapshot: jsonb("snapshot").$type<OrderSnapshot>().notNull(),
    trackingCode: varchar("tracking_code", { length: 60 }),
    /** Last known normalized carrier status (Deutsche Post), updated by the tracking poll. */
    trackingStatus: varchar("tracking_status", { length: 40 }),
    trackingStatusAt: timestamp("tracking_status_at", { withTimezone: true }),
    lastTrackedAt: timestamp("last_tracked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [
    index("orders_user_id_idx").on(table.userId),
    index("orders_status_idx").on(table.status),
    uniqueIndex("orders_guest_session_idx").on(table.guestSessionId),
    check("orders_owner_check", sql`(${table.userId} IS NOT NULL) OR (${table.guestSessionId} IS NOT NULL)`),
  ],
);

/** Encrypted immutable original PDF attached to a paid-capable uploaded-document order. */
/** Durable, idempotent queue for payment-confirmation email delivery. */
export const orderConfirmationOutbox = pgTable(
  "order_confirmation_outbox",
  {
    orderId: uuid("order_id").primaryKey().references(() => orders.id, { onDelete: "cascade" }),
    recipientEmail: varchar("recipient_email", { length: 255 }).notNull(),
    locale: varchar("locale", { length: 2 }).$type<"nl" | "de">().notNull().default("nl"),
    status: varchar("status", { length: 12 }).$type<"pending" | "sending" | "sent">().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    leaseToken: varchar("lease_token", { length: 36 }),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    /** Sanitized SMTP error code only; never store provider messages or recipient data here. */
    lastError: varchar("last_error", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [
    index("order_confirmation_outbox_due_idx").on(table.nextAttemptAt, table.createdAt),
    check("order_confirmation_outbox_locale_check", sql`${table.locale} IN ('nl', 'de')`),
    check("order_confirmation_outbox_status_check", sql`${table.status} IN ('pending', 'sending', 'sent')`),
    check("order_confirmation_outbox_attempts_check", sql`${table.attempts} >= 0`),
    check("order_confirmation_outbox_lease_check", sql`(
      (${table.status} = 'sending' AND ${table.leaseToken} IS NOT NULL AND ${table.leaseExpiresAt} IS NOT NULL)
      OR (${table.status} <> 'sending' AND ${table.leaseToken} IS NULL AND ${table.leaseExpiresAt} IS NULL)
    )`),
  ],
);

/** Explicitly consented marketing leads; unconfirmed or unsubscribed addresses are never sent campaigns. */
export const emailLeads = pgTable(
  "email_leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    locale: varchar("locale", { length: 2 }).$type<"nl" | "de">().notNull().default("nl"),
    source: varchar("source", { length: 40 }).notNull().default("landing"),
    tipsEmailsEnabled: boolean("tips_emails_enabled").notNull().default(false),
    campaignEmailsEnabled: boolean("campaign_emails_enabled").notNull().default(false),
    consentVersion: varchar("consent_version", { length: 40 }).notNull(),
    confirmationRevision: integer("confirmation_revision").notNull().default(1),
    consentedAt: timestamp("consented_at", { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("email_leads_status_idx").on(table.confirmedAt, table.unsubscribedAt),
    check("email_leads_locale_check", sql`${table.locale} IN ('nl', 'de')`),
    check("email_leads_confirmation_revision_check", sql`${table.confirmationRevision} BETWEEN 1 AND 2147483647`),
  ],
);

/** Immutable bilingual content for an explicitly queued, admin-created campaign. */
export const marketingCampaigns = pgTable(
  "marketing_campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestKey: uuid("request_key").notNull().unique(),
    titleNl: varchar("title_nl", { length: 140 }).notNull(),
    titleDe: varchar("title_de", { length: 140 }).notNull(),
    paragraphsNl: jsonb("paragraphs_nl").$type<string[]>().notNull(),
    paragraphsDe: jsonb("paragraphs_de").$type<string[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("marketing_campaigns_title_nl_check", sql`char_length(btrim(${table.titleNl})) BETWEEN 1 AND 140`),
    check("marketing_campaigns_title_de_check", sql`char_length(btrim(${table.titleDe})) BETWEEN 1 AND 140`),
    check("marketing_campaigns_paragraphs_nl_check", sql`jsonb_typeof(${table.paragraphsNl}) = 'array' AND jsonb_array_length(${table.paragraphsNl}) BETWEEN 1 AND 5`),
    check("marketing_campaigns_paragraphs_de_check", sql`jsonb_typeof(${table.paragraphsDe}) = 'array' AND jsonb_array_length(${table.paragraphsDe}) BETWEEN 1 AND 5`),
  ],
);

export type CommunicationEmailPayload = {
  trackingCode?: string | null;
  status?: string | null;
  statusLabel?: string | null;
  orderTitle?: string | null;
  confirmationRevision?: number;
};

/** Retryable, idempotent queue for account, order, and consented marketing emails. */
export const communicationEmailOutbox = pgTable(
  "communication_email_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventKey: varchar("event_key", { length: 200 }).notNull().unique(),
    kind: varchar("kind", { length: 32 }).$type<"welcome" | "shipment_sent" | "shipment_status" | "marketing_confirmation" | "tips" | "campaign">().notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => emailLeads.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").references(() => marketingCampaigns.id, { onDelete: "cascade" }),
    locale: varchar("locale", { length: 2 }).$type<"nl" | "de">().notNull().default("nl"),
    payload: jsonb("payload").$type<CommunicationEmailPayload>().notNull().default({}),
    status: varchar("status", { length: 12 }).$type<"pending" | "sending" | "sent" | "skipped">().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    leaseToken: varchar("lease_token", { length: 36 }),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    /** Sanitized SMTP code only; never store recipient or provider response text. */
    lastError: varchar("last_error", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [
    index("communication_email_outbox_due_idx").on(table.nextAttemptAt, table.createdAt),
    index("communication_email_outbox_user_idx").on(table.userId),
    index("communication_email_outbox_lead_idx").on(table.leadId),
    index("communication_email_outbox_campaign_idx").on(table.campaignId),
    check("communication_email_outbox_locale_check", sql`${table.locale} IN ('nl', 'de')`),
    check("communication_email_outbox_kind_check", sql`${table.kind} IN ('welcome', 'shipment_sent', 'shipment_status', 'marketing_confirmation', 'tips', 'campaign')`),
    check("communication_email_outbox_status_check", sql`${table.status} IN ('pending', 'sending', 'sent', 'skipped')`),
    check("communication_email_outbox_attempts_check", sql`${table.attempts} >= 0`),
    check("communication_email_outbox_lease_check", sql`(
      (${table.status} = 'sending' AND ${table.leaseToken} IS NOT NULL AND ${table.leaseExpiresAt} IS NOT NULL)
      OR (${table.status} <> 'sending' AND ${table.leaseToken} IS NULL AND ${table.leaseExpiresAt} IS NULL)
    )`),
    check("communication_email_outbox_scope_check", sql`(
      (${table.kind} = 'welcome' AND ${table.userId} IS NOT NULL AND ${table.orderId} IS NULL AND ${table.leadId} IS NULL AND ${table.campaignId} IS NULL)
      OR (${table.kind} = 'shipment_sent' AND ${table.orderId} IS NOT NULL AND ${table.leadId} IS NULL AND ${table.campaignId} IS NULL)
      OR (${table.kind} = 'shipment_status' AND ${table.orderId} IS NOT NULL AND ${table.leadId} IS NULL AND ${table.campaignId} IS NULL)
      OR (${table.kind} = 'marketing_confirmation' AND ${table.userId} IS NULL AND ${table.orderId} IS NULL AND ${table.leadId} IS NOT NULL AND ${table.campaignId} IS NULL)
      OR (${table.kind} = 'tips' AND ${table.orderId} IS NULL AND ${table.campaignId} IS NULL AND ((${table.userId} IS NOT NULL AND ${table.leadId} IS NULL) OR (${table.userId} IS NULL AND ${table.leadId} IS NOT NULL)))
      OR (${table.kind} = 'campaign' AND ${table.orderId} IS NULL AND ${table.campaignId} IS NOT NULL AND ((${table.userId} IS NOT NULL AND ${table.leadId} IS NULL) OR (${table.userId} IS NULL AND ${table.leadId} IS NOT NULL)))
    )`),
  ],
);

export const orderDocuments = pgTable("order_documents", {
  orderId: uuid("order_id").primaryKey().references(() => orders.id, { onDelete: "cascade" }),
  filename: varchar("filename", { length: 180 }).notNull(),
  pdfData: bytea("pdf_data").notNull(),
  pdfSize: integer("pdf_size").notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  pageCount: integer("page_count").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Experimental, disconnected reservation ledger. No current endpoint creates
 * rows or purchases postage. Do not use until upload-order approval, privacy
 * retention and reconciliation are implemented and reviewed.
 */
export const postalPostageJobs = pgTable("postal_postage_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  stripeSessionId: varchar("stripe_session_id", { length: 255 }).notNull(),
  paymentIntentId: varchar("payment_intent_id", { length: 255 }),
  chargeId: varchar("charge_id", { length: 255 }),
  /** ready | attempting | cart_ready | checkout_started | unknown. No automatic retry. */
  state: varchar("state", { length: 20 }).notNull().default("ready"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  providerCartId: varchar("provider_cart_id", { length: 18 }),
  cartRecordedAt: timestamp("cart_recorded_at", { withTimezone: true }),
  checkoutStartedAt: timestamp("checkout_started_at", { withTimezone: true }),
  unknownAt: timestamp("unknown_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("postal_postage_jobs_order_idx").on(table.orderId),
  uniqueIndex("postal_postage_jobs_session_idx").on(table.stripeSessionId),
  uniqueIndex("postal_postage_jobs_intent_idx").on(table.paymentIntentId),
  uniqueIndex("postal_postage_jobs_charge_idx").on(table.chargeId),
  uniqueIndex("postal_postage_jobs_cart_idx").on(table.providerCartId),
  check("postal_postage_jobs_state_check", sql`
    (${table.state} = 'ready' AND ${table.startedAt} IS NULL AND ${table.unknownAt} IS NULL AND ${table.paymentIntentId} IS NULL AND ${table.chargeId} IS NULL AND ${table.providerCartId} IS NULL AND ${table.cartRecordedAt} IS NULL AND ${table.checkoutStartedAt} IS NULL)
    OR (${table.state} = 'attempting' AND ${table.startedAt} IS NOT NULL AND ${table.unknownAt} IS NULL AND ${table.paymentIntentId} IS NOT NULL AND ${table.chargeId} IS NOT NULL AND ${table.providerCartId} IS NULL AND ${table.cartRecordedAt} IS NULL AND ${table.checkoutStartedAt} IS NULL)
    OR (${table.state} = 'cart_ready' AND ${table.startedAt} IS NOT NULL AND ${table.unknownAt} IS NULL AND ${table.paymentIntentId} IS NOT NULL AND ${table.chargeId} IS NOT NULL AND ${table.providerCartId} IS NOT NULL AND ${table.cartRecordedAt} IS NOT NULL AND ${table.checkoutStartedAt} IS NULL)
    OR (${table.state} = 'checkout_started' AND ${table.startedAt} IS NOT NULL AND ${table.unknownAt} IS NULL AND ${table.paymentIntentId} IS NOT NULL AND ${table.chargeId} IS NOT NULL AND ${table.providerCartId} IS NOT NULL AND ${table.cartRecordedAt} IS NOT NULL AND ${table.checkoutStartedAt} IS NOT NULL)
    OR (${table.state} = 'unknown' AND ${table.startedAt} IS NOT NULL AND ${table.unknownAt} IS NOT NULL AND ${table.paymentIntentId} IS NOT NULL AND ${table.chargeId} IS NOT NULL AND ((${table.providerCartId} IS NULL AND ${table.cartRecordedAt} IS NULL AND ${table.checkoutStartedAt} IS NULL) OR (${table.providerCartId} IS NOT NULL AND ${table.cartRecordedAt} IS NOT NULL)))`),
]);

export const personalProfiles = pgTable("personal_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  /** AES-256-GCM encrypted Profile JSON; never store private profile fields in browser storage. */
  encryptedData: text("encrypted_data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const clientProfiles = pgTable(
  "client_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 120 }).notNull(),
    fullName: varchar("full_name", { length: 200 }).notNull(),
    street: varchar("street", { length: 200 }).notNull().default(""),
    postalCode: varchar("postal_code", { length: 20 }).notNull().default(""),
    city: varchar("city", { length: 120 }).notNull().default(""),
    country: varchar("country", { length: 2 }).notNull().default("DE"),
    email: varchar("email", { length: 255 }).notNull().default(""),
    phone: varchar("phone", { length: 40 }).notNull().default(""),
    birthDate: varchar("birth_date", { length: 20 }).notNull().default(""),
    references: jsonb("references")
      .$type<ProfileReferenceDto[]>()
      .notNull()
      .default([]),
    signatureDataUrl: text("signature_data_url"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("client_profiles_user_id_idx").on(table.userId)],
);

/**
 * In-app notifications. Only the machine-readable kind plus a small payload are stored;
 * the bilingual copy is composed client-side so NL/DE switching stays instant.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** order_paid | order_sent */
    kind: varchar("kind", { length: 40 }).notNull(),
    payload: jsonb("payload")
      .$type<Record<string, string | number | null>>()
      .notNull()
      .default({}),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("notifications_user_id_idx").on(table.userId)],
);

/**
 * System settings for Stripe & SMTP, configurable directly by the admin via /admin.
 * Falls back to process.env when empty.
 */
export const stripeCreditGrants = pgTable(
  "stripe_credit_grants",
  {
    /** Stripe Checkout Session id is the idempotency key for one credit purchase. */
    stripeSessionId: varchar("stripe_session_id", { length: 255 }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credits: integer("credits").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("stripe_credit_grants_user_id_idx").on(table.userId)],
);

export const systemSettings = pgTable("system_settings", {
  id: varchar("id", { length: 50 }).primaryKey().default("default"),
  aiProvider: varchar("ai_provider", { length: 20 }),
  ollamaModel: varchar("ollama_model", { length: 100 }),
  ollamaVerifiedAt: timestamp("ollama_verified_at", { withTimezone: true }),
  ollamaVerifiedConfigHash: varchar("ollama_verified_config_hash", { length: 64 }),
  openaiApiKey: text("openai_api_key"),
  openaiModel: varchar("openai_model", { length: 100 }).default("gpt-4o"),
  openaiVerifiedAt: timestamp("openai_verified_at", { withTimezone: true }),
  /** Deutsche Post INTERNETMARKE API + Portokasse credentials, encrypted at rest. */
  deutschePostClientId: text("deutsche_post_client_id"),
  deutschePostClientSecret: text("deutsche_post_client_secret"),
  deutschePostUsername: text("deutsche_post_username"),
  deutschePostPassword: text("deutsche_post_password"),
  stripePublishableKey: varchar("stripe_publishable_key", { length: 255 }),
  stripeSecretKey: text("stripe_secret_key"),
  stripeWebhookSecret: text("stripe_webhook_secret"),
  stripeVerifiedAt: timestamp("stripe_verified_at", { withTimezone: true }),
  stripeWebhookVerifiedAt: timestamp("stripe_webhook_verified_at", { withTimezone: true }),
  smtpVerifiedAt: timestamp("smtp_verified_at", { withTimezone: true }),
  smtpHost: varchar("smtp_host", { length: 255 }),
  smtpPort: integer("smtp_port").default(587),
  smtpSecure: boolean("smtp_secure").default(false),
  smtpUser: varchar("smtp_user", { length: 255 }),
  smtpPass: text("smtp_pass"),
  mailFrom: varchar("mail_from", { length: 255 }),
  googleClientId: varchar("google_client_id", { length: 255 }),
  googleClientSecret: text("google_client_secret"),
  appleClientId: varchar("apple_client_id", { length: 255 }),
  appleTeamId: varchar("apple_team_id", { length: 64 }),
  appleKeyId: varchar("apple_key_id", { length: 64 }),
  /** Apple "Sign in with Apple" .p8 private key (stored encrypted). */
  appleSecret: text("apple_secret"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** WebAuthn passkey credentials (one row per authenticator). */
export const webauthnCredentials = pgTable("webauthn_credentials", {
  /** base64url credential id — the authenticator's unique handle. */
  id: varchar("id", { length: 255 }).primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  /** COSE public key bytes, base64url encoded. */
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull().default(0),
  transports: varchar("transports", { length: 100 }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type UserRow = typeof users.$inferSelect;
export type LetterRow = typeof letters.$inferSelect;
/**
 * User-submitted problem reports (Fase 4). Owner-isolated for the visitor,
 * triaged by the single admin. The optional attachment lives in the database
 * (never a public URL) and is only served through the authorized route.
 */
export const problemReports = pgTable(
  "problem_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subject: varchar("subject", { length: 160 }).notNull(),
    /** bug | improvement | account | payment | other */
    category: varchar("category", { length: 40 }).notNull().default("other"),
    description: text("description").notNull(),
    /** low | normal | high */
    priority: varchar("priority", { length: 10 }).notNull().default("normal"),
    /** new | in_progress | resolved | closed */
    status: varchar("status", { length: 20 }).notNull().default("new"),
    /** Pathname only — never query, hash or origin. */
    route: varchar("route", { length: 255 }),
    /** Whitelisted technical context (viewport, locale, user agent). Never cookies, headers or tokens. */
    context: jsonb("context").$type<ProblemReportContext | null>(),
    attachmentName: varchar("attachment_name", { length: 255 }),
    attachmentType: varchar("attachment_type", { length: 120 }),
    attachmentData: bytea("attachment_data"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("problem_reports_user_id_idx").on(table.userId)],
);

export type ContactRow = typeof contacts.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type ClientProfileRow = typeof clientProfiles.$inferSelect;
export type NotificationRow = typeof notifications.$inferSelect;
export type ProblemReportRow = typeof problemReports.$inferSelect;
export type SystemSettingsRow = typeof systemSettings.$inferSelect;

/**
 * Immutable, always-on audit trail of meaningful user actions. Never contains
 * secrets, tokens or message bodies; `detail` holds only whitelisted context.
 */
export const activityLog = pgTable(
  "activity_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    /** Stable action code, e.g. "auth.login", "letter.create", "order.create". */
    action: varchar("action", { length: 60 }).notNull(),
    /** Whitelisted context only (ids, counts). Never secrets or content. */
    detail: jsonb("detail").$type<Record<string, unknown> | null>(),
    /** Best-effort client address; null when not available. */
    ip: varchar("ip", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("activity_log_created_idx").on(table.createdAt),
    index("activity_log_user_idx").on(table.userId),
  ],
);

/**
 * Log of sent and (if a mailbox is configured) received emails. Outbound rows
 * are written only when email delivery is configured; never stores provider
 * error text beyond a sanitized status/code.
 */
export const emailLog = pgTable(
  "email_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    direction: varchar("direction", { length: 3 }).$type<"in" | "out">().notNull(),
    kind: varchar("kind", { length: 32 }).notNull().default("out"),
    toAddress: varchar("to_address", { length: 255 }),
    fromAddress: varchar("from_address", { length: 255 }),
    subject: varchar("subject", { length: 255 }),
    status: varchar("status", { length: 24 }).notNull().default("sent"),
    /** Sanitized provider status code only. */
    providerCode: varchar("provider_code", { length: 64 }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    leadId: uuid("lead_id").references(() => emailLeads.id, { onDelete: "set null" }),
    campaignId: uuid("campaign_id").references(() => marketingCampaigns.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("email_log_created_idx").on(table.createdAt),
    index("email_log_user_idx").on(table.userId),
    check("email_log_direction_check", sql`${table.direction} IN ('in', 'out')`),
  ],
);

export type ActivityLogRow = typeof activityLog.$inferSelect;
export type EmailLogRow = typeof emailLog.$inferSelect;

/* ── Mijn CollaBrains portal (additive; see docs/portal) ───────────────────
 * Every table is owned by a user and cascades with the account, so the existing
 * erasure route covers it. Every query must filter on user_id.
 */

export const portalCases = pgTable("portal_cases", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reference: varchar("reference", { length: 20 }).notNull().unique(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull().default(""),
  status: varchar("status", { length: 10 }).$type<"open" | "closed">().notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("portal_cases_user_idx").on(table.userId)]);

export const portalApplications = pgTable("portal_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  caseId: uuid("case_id").notNull().references(() => portalCases.id, { onDelete: "cascade" }),
  type: varchar("type", { length: 20 }).$type<PortalApplicationType>().notNull(),
  status: varchar("status", { length: 12 }).$type<PortalApplicationStatus>().notNull().default("draft"),
  data: jsonb("data").$type<Record<string, string>>().notNull().default({}),
  revision: integer("revision").notNull().default(1),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("portal_applications_user_idx").on(table.userId),
  index("portal_applications_status_idx").on(table.status),
  check("portal_applications_status_check", sql`${table.status} IN ('draft','submitted','in_review','needs_info','completed','withdrawn')`),
]);

/** Append-only application history. A database trigger rejects UPDATE (see migration). */
export const portalEvents = pgTable("portal_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  applicationId: uuid("application_id").notNull().references(() => portalApplications.id, { onDelete: "cascade" }),
  actor: varchar("actor", { length: 8 }).$type<"user" | "staff">().notNull(),
  fromStatus: varchar("from_status", { length: 12 }).$type<PortalApplicationStatus>(),
  toStatus: varchar("to_status", { length: 12 }).$type<PortalApplicationStatus>().notNull(),
  note: text("note").notNull().default(""),
  /** What was actually sent: answers and document hashes at the moment of submission. */
  snapshot: jsonb("snapshot").$type<{ data: Record<string, string>; documents: { filename: string; sha256: string }[] }>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("portal_events_application_idx").on(table.applicationId, table.createdAt)]);

export const portalMessages = pgTable("portal_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  caseId: uuid("case_id").references(() => portalCases.id, { onDelete: "cascade" }),
  sender: varchar("sender", { length: 8 }).$type<"user" | "staff">().notNull(),
  subject: varchar("subject", { length: 160 }).notNull(),
  body: text("body").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("portal_messages_user_idx").on(table.userId, table.createdAt)]);

/** Content is an AES-256-GCM envelope; never a public URL. */
export const portalDocuments = pgTable("portal_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  caseId: uuid("case_id").notNull().references(() => portalCases.id, { onDelete: "cascade" }),
  applicationId: uuid("application_id").references(() => portalApplications.id, { onDelete: "cascade" }),
  filename: varchar("filename", { length: 180 }).notNull(),
  mimeType: varchar("mime_type", { length: 40 }).notNull(),
  size: integer("size").notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  data: bytea("data").notNull(),
  /** Set once the document was part of a submission; it can no longer be removed individually. */
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("portal_documents_user_idx").on(table.userId)]);

/** A request only. It becomes an appointment when a staff member confirms it. */
export const portalAppointments = pgTable("portal_appointments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  topic: varchar("topic", { length: 160 }).notNull(),
  preferredDate: date("preferred_date", { mode: "string" }).notNull(),
  slot: varchar("slot", { length: 12 }).$type<"vormittag" | "nachmittag">().notNull(),
  channel: varchar("channel", { length: 8 }).$type<"telefon" | "video">().notNull(),
  status: varchar("status", { length: 10 }).$type<"requested" | "confirmed" | "cancelled">().notNull().default("requested"),
  confirmedFor: timestamp("confirmed_for", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("portal_appointments_user_idx").on(table.userId)]);

/* ----------------------------- DIN 5008 mail items ----------------------------- */

/** Last issued sequence number per year; incremented atomically. */
export const mailBarcodeCounters = pgTable("mail_barcode_counters", {
  year: integer("year").primaryKey(),
  lastSequence: integer("last_sequence").notNull(),
});

export const mailItems = pgTable("mail_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  barcode: varchar("barcode", { length: 16 }).notNull().unique(),
  recipientType: text("recipient_type").$type<RecipientType>().notNull(),
  recipientLines: jsonb("recipient_lines").$type<string[]>().notNull(),
  reference: varchar("reference", { length: 60 }),
  deadlineDate: date("deadline_date"),
  postageMode: text("postage_mode").$type<"MUSTER_ECC200" | "LIVE_DV">().notNull().default("MUSTER_ECC200"),
  status: text("status").$type<MailStatus>().notNull().default("CREATED"),
  pdfSha256: char("pdf_sha256", { length: 64 }).notNull(),
  /** The exact PDF that was rendered, encrypted at rest. */
  pdfData: customType<{ data: Buffer }>({ dataType: () => "bytea" })("pdf_data").notNull(),
  paperlessDocId: integer("paperless_doc_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("mail_items_status_idx").on(table.status, table.updatedAt),
  check("mail_items_status_check", sql`${table.status} IN ('CREATED','PRINTED','READY_FOR_PICKUP','DISPATCHED','RETURNED','CANCELLED')`),
  check("mail_items_recipient_type_check", sql`${table.recipientType} IN ('business','court','lawyer')`),
  check("mail_items_postage_mode_check", sql`${table.postageMode} IN ('MUSTER_ECC200','LIVE_DV')`),
]);

/** Append-only; a database trigger rejects UPDATE and DELETE. */
export const mailScanEvents = pgTable("mail_scan_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  mailItemId: uuid("mail_item_id").notNull().references(() => mailItems.id, { onDelete: "restrict" }),
  barcode: varchar("barcode", { length: 16 }).notNull(),
  fromStatus: text("from_status").$type<MailStatus>().notNull(),
  toStatus: text("to_status").$type<MailStatus>().notNull(),
  station: varchar("station", { length: 60 }).notNull(),
  operatorId: varchar("operator_id", { length: 60 }).notNull(),
  scannedAt: timestamp("scanned_at", { withTimezone: true }).notNull().defaultNow(),
  idempotencyKey: varchar("idempotency_key", { length: 100 }).notNull().unique(),
}, (table) => [index("mail_scan_events_item_idx").on(table.mailItemId, table.scannedAt)]);

/** Append-only log of carrier tracking updates for sent orders. */
export const shipmentTrackingEvents = pgTable("shipment_tracking_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  trackingCode: varchar("tracking_code", { length: 60 }).notNull(),
  status: varchar("status", { length: 40 }).notNull(),
  rawStatus: varchar("raw_status", { length: 120 }).notNull(),
  detail: varchar("detail", { length: 400 }),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  /** Carrier status + moment make inserts idempotent across polls. */
  eventKey: varchar("event_key", { length: 200 }).notNull().unique(),
}, (table) => [
  index("shipment_tracking_events_order_idx").on(table.orderId, table.occurredAt),
  check("shipment_tracking_events_status_check", sql`${table.status} IN ('unknown','accepted','in_transit','out_for_delivery','delivered','returned','exception')`),
]);
