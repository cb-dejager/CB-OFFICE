CREATE TABLE "communication_email_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_key" varchar(200) NOT NULL,
	"kind" varchar(32) NOT NULL,
	"user_id" uuid,
	"order_id" uuid,
	"lead_id" uuid,
	"campaign_id" uuid,
	"locale" varchar(2) DEFAULT 'nl' NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_token" varchar(36),
	"lease_expires_at" timestamp with time zone,
	"last_error" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "communication_email_outbox_event_key_unique" UNIQUE("event_key"),
	CONSTRAINT "communication_email_outbox_locale_check" CHECK ("communication_email_outbox"."locale" IN ('nl', 'de')),
	CONSTRAINT "communication_email_outbox_kind_check" CHECK ("communication_email_outbox"."kind" IN ('welcome', 'shipment_sent', 'marketing_confirmation', 'tips', 'campaign')),
	CONSTRAINT "communication_email_outbox_status_check" CHECK ("communication_email_outbox"."status" IN ('pending', 'sending', 'sent', 'skipped')),
	CONSTRAINT "communication_email_outbox_attempts_check" CHECK ("communication_email_outbox"."attempts" >= 0),
	CONSTRAINT "communication_email_outbox_lease_check" CHECK ((
      ("communication_email_outbox"."status" = 'sending' AND "communication_email_outbox"."lease_token" IS NOT NULL AND "communication_email_outbox"."lease_expires_at" IS NOT NULL)
      OR ("communication_email_outbox"."status" <> 'sending' AND "communication_email_outbox"."lease_token" IS NULL AND "communication_email_outbox"."lease_expires_at" IS NULL)
    )),
	CONSTRAINT "communication_email_outbox_scope_check" CHECK ((
      ("communication_email_outbox"."kind" = 'welcome' AND "communication_email_outbox"."user_id" IS NOT NULL AND "communication_email_outbox"."order_id" IS NULL AND "communication_email_outbox"."lead_id" IS NULL AND "communication_email_outbox"."campaign_id" IS NULL)
      OR ("communication_email_outbox"."kind" = 'shipment_sent' AND "communication_email_outbox"."order_id" IS NOT NULL AND "communication_email_outbox"."lead_id" IS NULL AND "communication_email_outbox"."campaign_id" IS NULL)
      OR ("communication_email_outbox"."kind" = 'marketing_confirmation' AND "communication_email_outbox"."user_id" IS NULL AND "communication_email_outbox"."order_id" IS NULL AND "communication_email_outbox"."lead_id" IS NOT NULL AND "communication_email_outbox"."campaign_id" IS NULL)
      OR ("communication_email_outbox"."kind" = 'tips' AND "communication_email_outbox"."order_id" IS NULL AND "communication_email_outbox"."campaign_id" IS NULL AND (("communication_email_outbox"."user_id" IS NOT NULL AND "communication_email_outbox"."lead_id" IS NULL) OR ("communication_email_outbox"."user_id" IS NULL AND "communication_email_outbox"."lead_id" IS NOT NULL)))
      OR ("communication_email_outbox"."kind" = 'campaign' AND "communication_email_outbox"."order_id" IS NULL AND "communication_email_outbox"."campaign_id" IS NOT NULL AND (("communication_email_outbox"."user_id" IS NOT NULL AND "communication_email_outbox"."lead_id" IS NULL) OR ("communication_email_outbox"."user_id" IS NULL AND "communication_email_outbox"."lead_id" IS NOT NULL)))
    ))
);
--> statement-breakpoint
CREATE TABLE "email_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"locale" varchar(2) DEFAULT 'nl' NOT NULL,
	"source" varchar(40) DEFAULT 'landing' NOT NULL,
	"tips_emails_enabled" boolean DEFAULT false NOT NULL,
	"campaign_emails_enabled" boolean DEFAULT false NOT NULL,
	"consent_version" varchar(40) NOT NULL,
	"confirmation_revision" integer DEFAULT 1 NOT NULL,
	"consented_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_leads_email_unique" UNIQUE("email"),
	CONSTRAINT "email_leads_locale_check" CHECK ("email_leads"."locale" IN ('nl', 'de')),
	CONSTRAINT "email_leads_confirmation_revision_check" CHECK ("email_leads"."confirmation_revision" BETWEEN 1 AND 2147483647)
);
--> statement-breakpoint
CREATE TABLE "marketing_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_key" uuid NOT NULL,
	"title_nl" varchar(140) NOT NULL,
	"title_de" varchar(140) NOT NULL,
	"paragraphs_nl" jsonb NOT NULL,
	"paragraphs_de" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketing_campaigns_request_key_unique" UNIQUE("request_key"),
	CONSTRAINT "marketing_campaigns_title_nl_check" CHECK (char_length(btrim("marketing_campaigns"."title_nl")) BETWEEN 1 AND 140),
	CONSTRAINT "marketing_campaigns_title_de_check" CHECK (char_length(btrim("marketing_campaigns"."title_de")) BETWEEN 1 AND 140),
	CONSTRAINT "marketing_campaigns_paragraphs_nl_check" CHECK (jsonb_typeof("marketing_campaigns"."paragraphs_nl") = 'array' AND jsonb_array_length("marketing_campaigns"."paragraphs_nl") BETWEEN 1 AND 5),
	CONSTRAINT "marketing_campaigns_paragraphs_de_check" CHECK (jsonb_typeof("marketing_campaigns"."paragraphs_de") = 'array' AND jsonb_array_length("marketing_campaigns"."paragraphs_de") BETWEEN 1 AND 5)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "shipment_status_emails_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "tips_emails_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "campaign_emails_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "preferred_locale" varchar(2) DEFAULT 'nl' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "marketing_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "marketing_withdrawn_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "communication_email_outbox" ADD CONSTRAINT "communication_email_outbox_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_email_outbox" ADD CONSTRAINT "communication_email_outbox_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_email_outbox" ADD CONSTRAINT "communication_email_outbox_lead_id_email_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."email_leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communication_email_outbox" ADD CONSTRAINT "communication_email_outbox_campaign_id_marketing_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."marketing_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "communication_email_outbox_due_idx" ON "communication_email_outbox" USING btree ("next_attempt_at","created_at");--> statement-breakpoint
CREATE INDEX "communication_email_outbox_user_idx" ON "communication_email_outbox" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "communication_email_outbox_lead_idx" ON "communication_email_outbox" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "communication_email_outbox_campaign_idx" ON "communication_email_outbox" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "email_leads_status_idx" ON "email_leads" USING btree ("confirmed_at","unsubscribed_at");