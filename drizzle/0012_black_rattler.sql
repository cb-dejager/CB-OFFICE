CREATE TABLE "uploaded_letter_previews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"draft_id" uuid NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"pdf_data" "bytea" NOT NULL,
	"pdf_size" integer NOT NULL,
	"page_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "uploaded_letter_previews" ADD CONSTRAINT "uploaded_letter_previews_draft_id_uploaded_letter_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."uploaded_letter_drafts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "uploaded_letter_previews" ADD CONSTRAINT "uploaded_letter_previews_snapshot_id_uploaded_letter_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."uploaded_letter_snapshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uploaded_letter_previews_draft_idx" ON "uploaded_letter_previews" USING btree ("draft_id");