CREATE TABLE "inboxes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"handle" varchar(6),
	"domain" varchar(255),
	"stalwart_id" integer,
	"stripe_customer_id" varchar(255),
	"stripe_subscription_id" varchar(255),
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inboxes" ADD CONSTRAINT "inboxes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inboxes_user_unique" ON "inboxes" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inboxes_handle_unique" ON "inboxes" USING btree ("handle");--> statement-breakpoint
CREATE INDEX "inboxes_subscription_idx" ON "inboxes" USING btree ("stripe_subscription_id");--> statement-breakpoint
