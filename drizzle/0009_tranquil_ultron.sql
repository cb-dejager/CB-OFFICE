ALTER TABLE "uploaded_letter_drafts" ADD COLUMN "source_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "uploaded_letter_drafts" ADD COLUMN "source_reviewed_revision" integer;--> statement-breakpoint
ALTER TABLE "uploaded_letter_drafts" ADD COLUMN "source_reviewed_sha256" varchar(64);