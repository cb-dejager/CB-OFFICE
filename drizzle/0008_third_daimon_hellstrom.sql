ALTER TABLE "uploaded_letter_drafts" ADD COLUMN "sender_address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "uploaded_letter_drafts" ADD COLUMN "recipient_address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "uploaded_letter_drafts" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;