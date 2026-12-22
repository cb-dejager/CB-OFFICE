CREATE TABLE "order_confirmation_outbox" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"recipient_email" varchar(255) NOT NULL,
	"locale" varchar(2) DEFAULT 'nl' NOT NULL,
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_token" varchar(36),
	"lease_expires_at" timestamp with time zone,
	"last_error" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "order_confirmation_outbox_locale_check" CHECK ("order_confirmation_outbox"."locale" IN ('nl', 'de')),
	CONSTRAINT "order_confirmation_outbox_status_check" CHECK ("order_confirmation_outbox"."status" IN ('pending', 'sending', 'sent')),
	CONSTRAINT "order_confirmation_outbox_attempts_check" CHECK ("order_confirmation_outbox"."attempts" >= 0),
	CONSTRAINT "order_confirmation_outbox_lease_check" CHECK ((
      ("order_confirmation_outbox"."status" = 'sending' AND "order_confirmation_outbox"."lease_token" IS NOT NULL AND "order_confirmation_outbox"."lease_expires_at" IS NOT NULL)
      OR ("order_confirmation_outbox"."status" <> 'sending' AND "order_confirmation_outbox"."lease_token" IS NULL AND "order_confirmation_outbox"."lease_expires_at" IS NULL)
    ))
);
--> statement-breakpoint
ALTER TABLE "order_confirmation_outbox" ADD CONSTRAINT "order_confirmation_outbox_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_confirmation_outbox_due_idx" ON "order_confirmation_outbox" USING btree ("next_attempt_at","created_at");