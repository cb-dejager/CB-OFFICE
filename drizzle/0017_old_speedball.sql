CREATE TABLE "guest_order_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guest_session_id" uuid NOT NULL,
	"filename" varchar(180) NOT NULL,
	"pdf_data" "bytea" NOT NULL,
	"pdf_size" integer NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"page_count" integer NOT NULL,
	"encrypted_data" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guest_order_drafts_guest_session_id_unique" UNIQUE("guest_session_id")
);
--> statement-breakpoint
CREATE TABLE "guest_order_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"checkout_attempt" integer DEFAULT 1 NOT NULL,
	"claimed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guest_order_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "order_documents" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"filename" varchar(180) NOT NULL,
	"pdf_data" "bytea" NOT NULL,
	"pdf_size" integer NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"page_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "guest_session_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "terms_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "terms_version" varchar(40);--> statement-breakpoint
ALTER TABLE "guest_order_drafts" ADD CONSTRAINT "guest_order_drafts_guest_session_id_guest_order_sessions_id_fk" FOREIGN KEY ("guest_session_id") REFERENCES "public"."guest_order_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_order_sessions" ADD CONSTRAINT "guest_order_sessions_claimed_by_user_id_users_id_fk" FOREIGN KEY ("claimed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_documents" ADD CONSTRAINT "order_documents_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guest_order_drafts_expiry_idx" ON "guest_order_drafts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "guest_order_sessions_expiry_idx" ON "guest_order_sessions" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_guest_session_id_guest_order_sessions_id_fk" FOREIGN KEY ("guest_session_id") REFERENCES "public"."guest_order_sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_guest_session_idx" ON "orders" USING btree ("guest_session_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_owner_check" CHECK (("orders"."user_id" IS NOT NULL) OR ("orders"."guest_session_id" IS NOT NULL));