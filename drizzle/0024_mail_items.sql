CREATE TABLE "mail_barcode_counters" (
	"year" integer PRIMARY KEY NOT NULL,
	"last_sequence" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mail_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"barcode" varchar(16) NOT NULL,
	"recipient_type" text NOT NULL,
	"recipient_lines" jsonb NOT NULL,
	"reference" varchar(60),
	"deadline_date" date,
	"postage_mode" text DEFAULT 'MUSTER_ECC200' NOT NULL,
	"status" text DEFAULT 'CREATED' NOT NULL,
	"pdf_sha256" char(64) NOT NULL,
	"pdf_data" "bytea" NOT NULL,
	"paperless_doc_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_items_barcode_unique" UNIQUE("barcode"),
	CONSTRAINT "mail_items_status_check" CHECK ("mail_items"."status" IN ('CREATED','PRINTED','READY_FOR_PICKUP','DISPATCHED','RETURNED','CANCELLED')),
	CONSTRAINT "mail_items_recipient_type_check" CHECK ("mail_items"."recipient_type" IN ('business','court','lawyer')),
	CONSTRAINT "mail_items_postage_mode_check" CHECK ("mail_items"."postage_mode" IN ('MUSTER_ECC200','LIVE_DV'))
);
--> statement-breakpoint
CREATE TABLE "mail_scan_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mail_item_id" uuid NOT NULL,
	"barcode" varchar(16) NOT NULL,
	"from_status" text NOT NULL,
	"to_status" text NOT NULL,
	"station" varchar(60) NOT NULL,
	"operator_id" varchar(60) NOT NULL,
	"scanned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"idempotency_key" varchar(100) NOT NULL,
	CONSTRAINT "mail_scan_events_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "mail_scan_events" ADD CONSTRAINT "mail_scan_events_mail_item_id_mail_items_id_fk" FOREIGN KEY ("mail_item_id") REFERENCES "public"."mail_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_items_status_idx" ON "mail_items" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "mail_scan_events_item_idx" ON "mail_scan_events" USING btree ("mail_item_id","scanned_at");