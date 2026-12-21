CREATE TABLE "uploaded_letter_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"draft_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"source_sha256" varchar(64) NOT NULL,
	"sender_address" text NOT NULL,
	"recipient_address" text NOT NULL,
	"source_reviewed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "uploaded_letter_snapshots" ADD CONSTRAINT "uploaded_letter_snapshots_draft_id_uploaded_letter_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."uploaded_letter_drafts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uploaded_letter_snapshots_draft_revision_idx" ON "uploaded_letter_snapshots" USING btree ("draft_id","revision");