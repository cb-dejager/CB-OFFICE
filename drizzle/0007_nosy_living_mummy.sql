CREATE TABLE "uploaded_letter_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"filename" varchar(180) NOT NULL,
	"pdf_data" "bytea" NOT NULL,
	"pdf_size" integer NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"page_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "uploaded_letter_drafts" ADD CONSTRAINT "uploaded_letter_drafts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "uploaded_letter_drafts_user_idx" ON "uploaded_letter_drafts" USING btree ("user_id");