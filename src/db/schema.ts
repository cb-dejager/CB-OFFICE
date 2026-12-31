import { sql } from 'drizzle-orm';
import {
  pgTable,
  check,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  integer,
  bigint,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  name: varchar('name', { length: 255 }),
  locale: varchar('locale', { length: 10 }).default('nl'),
  isDemo: boolean('is_demo').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const passkeys = pgTable(
  'passkeys',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    publicKey: text('public_key').notNull(),
    counter: bigint('counter', { mode: 'number' }).notNull().default(0),
    transports: jsonb('transports').$type<string[]>().notNull().default([]),
    deviceType: varchar('device_type', { length: 20 }).notNull().default('singleDevice'),
    backedUp: boolean('backed_up').notNull().default(false),
    name: varchar('name', { length: 120 }).notNull().default('Passkey'),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('passkeys_user_idx').on(t.userId)],
);

// Elke gebruiker ziet uitsluitend zijn/haar eigen archief. De koppeling met
// Paperless loopt via één herkenbare tag per gebruiker; alle queries en
// uploads van Office filteren/zetten die tag server-side.
export const paperlessTags = pgTable(
  'paperless_tags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id').notNull(),
    tagName: varchar('tag_name', { length: 255 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('paperless_tags_user_unique').on(t.userId), uniqueIndex('paperless_tags_tagid_unique').on(t.tagId)],
);

// Per-user Braini-geheugen: voorkeuren die de AI-brief meegeeft (afzender,
// toon, afsluiting en vrije context). Nooit gedeeld en nooit in de bron-tekst.
export const brainiMemory = pgTable(
  'braini_memory',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    senderName: varchar('sender_name', { length: 255 }),
    signature: varchar('signature', { length: 160 }),
    tone: varchar('tone', { length: 12 }).$type<'formal' | 'friendly'>().notNull().default('formal'),
    about: text('about'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('braini_memory_user_unique').on(t.userId)],
);

// Eén gepersonaliseerde klant-inbox (max 6 tekens) per Stripe-abonnement.
// De handle wordt pas gekozen als het abonnement actief is; Stalwart maakt
// de mailbox aan op het moment dat de klant de handle indient.
export const inboxes = pgTable(
  'inboxes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    handle: varchar('handle', { length: 6 }),
    domain: varchar('domain', { length: 255 }),
    stalwartId: integer('stalwart_id'),
    stripeCustomerId: varchar('stripe_customer_id', { length: 255 }),
    stripeSubscriptionId: varchar('stripe_subscription_id', { length: 255 }),
    status: varchar('status', { length: 20 })
      .$type<'pending' | 'active' | 'suspended'>()
      .notNull()
      .default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('inboxes_user_unique').on(t.userId),
    uniqueIndex('inboxes_handle_unique').on(t.handle),
    index('inboxes_subscription_idx').on(t.stripeSubscriptionId),
  ],
);

// Eén rij per (gebruiker, bestandsinhoud): een retry na een gateway-timeout mag
// geen tweede document in het persoonlijke archief zetten. Binnen het venster in
// src/lib/archive-uploads.ts hergebruiken we het resultaat van de eerste poging.
export const archiveUploads = pgTable(
  'archive_uploads',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    checksum: varchar('checksum', { length: 64 }).notNull(),
    status: varchar('status', { length: 12 })
      .$type<'pending' | 'done' | 'failed'>()
      .notNull()
      .default('pending'),
    // Paperless-taak (UUID) en het document dat er uiteindelijk uit volgt.
    taskId: varchar('task_id', { length: 64 }),
    documentId: integer('document_id'),
    error: varchar('error', { length: 120 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('archive_uploads_user_checksum_unique').on(t.userId, t.checksum),
    index('archive_uploads_created_idx').on(t.createdAt),
  ],
);

// Eén rij per scanaanvraag die op de achtergrond bij Paperless loopt. De status
// staat in PostgreSQL en niet in geheugen, zodat een poll bij een andere replica
// hetzelfde antwoord geeft. Rijen ouder dan een kwartier worden opgeruimd; de
// bijbehorende tijdelijke Paperless-documenten gaan dan mee, tenzij de gebruiker
// ze met `kept` in het archief heeft gezet.
export const scanTasks = pgTable(
  'scan_tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 12 })
      .$type<'pending' | 'done' | 'failed'>()
      .notNull()
      .default('pending'),
    pageCount: integer('page_count').notNull(),
    result: jsonb('result').$type<unknown>(),
    error: varchar('error', { length: 120 }),
    // Bewust bewaard in het archief: de tijdelijke tag is er dan af gehaald (#81).
    kept: boolean('kept').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('scan_tasks_created_idx').on(t.createdAt), index('scan_tasks_user_idx').on(t.userId)],
);

// Challenges live in PostgreSQL rather than a client cookie: every ceremony is
// single-use, expires quickly and remains valid across Dokploy replicas.
export const webauthnChallenges = pgTable(
  'webauthn_challenges',
  {
    challenge: text('challenge').primaryKey(),
    kind: varchar('kind', { length: 16 }).$type<'register' | 'login'>().notNull(),
    userId: uuid('user_id'),
    email: varchar('email', { length: 255 }),
    displayName: varchar('display_name', { length: 255 }),
    locale: varchar('locale', { length: 10 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('webauthn_challenges_expiry_idx').on(t.expiresAt)],
);

export const adminSessions = pgTable('admin_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const profiles = pgTable('profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  label: varchar('label', { length: 255 }).notNull(),
  fullName: varchar('full_name', { length: 255 }).notNull(),
  address: text('address'),
  postalCode: varchar('postal_code', { length: 20 }),
  city: varchar('city', { length: 120 }),
  country: varchar('country', { length: 2 }).default('NL'),
  email: varchar('email', { length: 255 }),
  phone: varchar('phone', { length: 50 }),
  iban: varchar('iban', { length: 34 }),
  dob: varchar('dob', { length: 20 }),
  kvk: varchar('kvk', { length: 20 }),
  isDefault: boolean('is_default').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const contacts = pgTable('contacts', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  organization: varchar('organization', { length: 255 }),
  address: text('address'),
  postalCode: varchar('postal_code', { length: 20 }),
  city: varchar('city', { length: 120 }),
  country: varchar('country', { length: 2 }).default('NL'),
  email: varchar('email', { length: 255 }),
  phone: varchar('phone', { length: 50 }),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const letters = pgTable(
  'letters',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 255 }).notNull(),
    subject: varchar('subject', { length: 255 }),
    body: text('body').notNull().default(''),
    recipientName: varchar('recipient_name', { length: 255 }),
    recipientAddress: text('recipient_address'),
    recipientCountry: varchar('recipient_country', { length: 2 }).default('NL'),
    senderName: varchar('sender_name', { length: 255 }),
    senderAddress: text('sender_address'),
    senderCountry: varchar('sender_country', { length: 2 }).default('NL'),
    kind: varchar('kind', { length: 20 }).default('letter'),
    formFields: jsonb('form_fields'),
    locale: varchar('locale', { length: 10 }).default('nl'),
    status: varchar('status', { length: 20 }).default('draft'),
    deadlineHint: varchar('deadline_hint', { length: 255 }),
    signature: text('signature'),
    creationKey: uuid('creation_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('letter_create_once').on(t.userId, t.creationKey)],
);

// Only the preceding ten unsigned drafts can be restored. A snapshot is not an order.
export const letterVersions = pgTable(
  'letter_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    letterId: uuid('letter_id')
      .notNull()
      .references(() => letters.id, { onDelete: 'cascade' }),
    document: jsonb('document').$type<Record<string, string>>().notNull(),
    savedAt: timestamp('saved_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('letter_versions_by_letter').on(t.userId, t.letterId, t.savedAt)],
);

export const deadlines = pgTable('deadlines', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  letterId: uuid('letter_id').references(() => letters.id, { onDelete: 'set null' }),
  profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
  title: varchar('title', { length: 255 }).notNull(),
  actionDate: varchar('action_date', { length: 20 }).notNull(),
  reminderDays: integer('reminder_days').default(7),
  done: boolean('done').default(false),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    letterId: uuid('letter_id').references(() => letters.id, { onDelete: 'set null' }),
    orderNumber: varchar('order_number', { length: 30 }).notNull().unique(),
    recipientName: varchar('recipient_name', { length: 255 }).notNull(),
    recipientAddress: text('recipient_address').notNull(),
    recipientCountry: varchar('recipient_country', { length: 2 }).notNull(),
    senderName: varchar('sender_name', { length: 255 }).notNull(),
    senderAddress: text('sender_address').notNull(),
    senderCountry: varchar('sender_country', { length: 2 }).notNull(),
    subject: varchar('subject', { length: 255 }),
    body: text('body').notNull(),
    kind: varchar('kind', { length: 20 }).default('letter'),
    formFields: jsonb('form_fields'),
    status: varchar('status', { length: 20 }).default('pending'),
    shippingMethod: varchar('shipping_method', { length: 30 }).default('standard'),
    priceCents: integer('price_cents').default(149),
    trackingCode: varchar('tracking_code', { length: 100 }),
    // Eigen code per poststuk (CB + jaar + volgnummer + controleletter) en het
    // resultaat van de vervoerderkoppeling. De code staat ook in het adresvenster
    // van de definitieve brief, zodat printkamer en vervoerder hetzelfde lezen.
    barcode: varchar('barcode', { length: 40 }).unique(),
    labelStatus: varchar('label_status', { length: 20 }),
    label: jsonb('label').$type<{
      provider: 'sendcloud' | 'deutschepost' | 'internal';
      barcode: string;
      tracking: string | null;
      url: string | null;
      trackingUrl: string | null;
      status: 'created' | 'failed';
      error: string | null;
      createdAt: string;
    }>(),
    // Wanneer de definitieve brief in het persoonlijke archief van de afzender
    // is gezet. NULL = nog niet (of geen archief geconfigureerd).
    archivedAt: timestamp('archived_at'),
    guestEmail: varchar('guest_email', { length: 255 }),
    snapshot: jsonb('snapshot'),
    // Legacy orders were simulations. No existing row may become a live print job.
    checkoutMode: varchar('checkout_mode', { length: 12 })
      .$type<'preview' | 'test' | 'live'>()
      .notNull()
      .default('preview'),
    checkoutLocale: varchar('checkout_locale', { length: 2 }).$type<'nl' | 'de'>().notNull().default('nl'),
    requestKey: uuid('request_key'),
    stripeSessionId: varchar('stripe_session_id', { length: 255 }).unique(),
    letterRevision: varchar('letter_revision', { length: 36 }),
    pageCount: integer('page_count').notNull().default(1),
    termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    printedAt: timestamp('printed_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    serviceRating: integer('service_rating'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('orders_customer_request_idx').on(t.userId, t.requestKey),
    index('orders_mode_status_idx').on(t.checkoutMode, t.status),
    index('orders_user_date_idx').on(t.userId, t.createdAt),
    check('order_service_rating_range', sql`${t.serviceRating} between 1 and 5`),
  ],
);

// A receipt and a shipping notice may each be queued only once for an order.
// The job stores no address or letter content. Recipient details are read at delivery time.
export const orderEmails = pgTable(
  'order_emails',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 12 }).$type<'paid' | 'sent'>().notNull(),
    attempts: integer('attempts').notNull().default(0),
    nextAt: timestamp('next_at', { withTimezone: true }).notNull().defaultNow(),
    lease: uuid('lease'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('order_emails_kind_idx').on(t.orderId, t.kind),
    index('order_emails_due_idx').on(t.deliveredAt, t.nextAt),
  ],
);

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  kind: varchar('kind', { length: 30 }).notNull(),
  payload: jsonb('payload'),
  isRead: boolean('is_read').default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Office Premium-tegoed (pdf ondertekenen): een ledger, geen saldo-kolom. Het
// saldo is de som van de delta's, elke bijschrijving is te herleiden tot een
// betaling en elke afschrijving tot een ondertekening. De unieke Stripe-sessie
// per regel maakt de webhook idempotent — Stripe stuurt events opnieuw.
export const creditEntries = pgTable(
  'credit_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    delta: integer('delta').notNull(),
    reason: varchar('reason', { length: 40 }).notNull(),
    stripeSessionId: varchar('stripe_session_id', { length: 255 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('credit_session_once').on(t.userId, t.stripeSessionId),
    index('credit_user_created').on(t.userId, t.createdAt),
  ],
);

// Eén regel per ondertekening door een ingelogde klant: de gratis telling (drie
// per account), de afboeking van een tegoed, en de vraag hoeveel mensen dit
// echt gebruiken. `paid_with` zegt welke van de drie het was.
export const signatureJobs = pgTable(
  'signature_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    pages: integer('pages').notNull().default(1),
    paidWith: varchar('paid_with', { length: 20 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('signature_user_created').on(t.userId, t.createdAt)],
);
