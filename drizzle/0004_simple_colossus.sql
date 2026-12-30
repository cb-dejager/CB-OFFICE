CREATE TABLE "archive_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"checksum" varchar(64) NOT NULL,
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"task_id" varchar(64),
	"document_id" integer,
	"error" varchar(120),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "archive_uploads" ADD CONSTRAINT "archive_uploads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "archive_uploads_user_checksum_unique" ON "archive_uploads" USING btree ("user_id","checksum");--> statement-breakpoint
CREATE INDEX "archive_uploads_created_idx" ON "archive_uploads" USING btree ("created_at");