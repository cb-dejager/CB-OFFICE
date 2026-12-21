CREATE TABLE "postal_postage_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"stripe_session_id" varchar(255) NOT NULL,
	"payment_intent_id" varchar(255),
	"charge_id" varchar(255),
	"state" varchar(20) DEFAULT 'ready' NOT NULL,
	"started_at" timestamp with time zone,
	"unknown_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "postal_postage_jobs_state_check" CHECK (("postal_postage_jobs"."state" = 'ready' AND "postal_postage_jobs"."started_at" IS NULL AND "postal_postage_jobs"."unknown_at" IS NULL AND "postal_postage_jobs"."payment_intent_id" IS NULL AND "postal_postage_jobs"."charge_id" IS NULL) OR ("postal_postage_jobs"."state" = 'attempting' AND "postal_postage_jobs"."started_at" IS NOT NULL AND "postal_postage_jobs"."unknown_at" IS NULL AND "postal_postage_jobs"."payment_intent_id" IS NOT NULL AND "postal_postage_jobs"."charge_id" IS NOT NULL) OR ("postal_postage_jobs"."state" = 'unknown' AND "postal_postage_jobs"."started_at" IS NOT NULL AND "postal_postage_jobs"."unknown_at" IS NOT NULL AND "postal_postage_jobs"."payment_intent_id" IS NOT NULL AND "postal_postage_jobs"."charge_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "postal_postage_jobs" ADD CONSTRAINT "postal_postage_jobs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "postal_postage_jobs_order_idx" ON "postal_postage_jobs" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "postal_postage_jobs_session_idx" ON "postal_postage_jobs" USING btree ("stripe_session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "postal_postage_jobs_intent_idx" ON "postal_postage_jobs" USING btree ("payment_intent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "postal_postage_jobs_charge_idx" ON "postal_postage_jobs" USING btree ("charge_id");