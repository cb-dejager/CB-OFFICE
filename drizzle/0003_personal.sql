CREATE TABLE "paperless_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"tag_id" integer NOT NULL,
	"tag_name" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "paperless_tags" ADD CONSTRAINT "paperless_tags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "paperless_tags_user_unique" ON "paperless_tags" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "paperless_tags_tagid_unique" ON "paperless_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE TABLE "braini_memory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"sender_name" varchar(255),
	"signature" varchar(160),
	"tone" varchar(12) DEFAULT 'formal' NOT NULL,
	"about" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "braini_memory" ADD CONSTRAINT "braini_memory_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "braini_memory_user_unique" ON "braini_memory" USING btree ("user_id");--> statement-breakpoint
