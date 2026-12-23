CREATE TABLE "portal_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"type" varchar(20) NOT NULL,
	"status" varchar(12) DEFAULT 'draft' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_applications_status_check" CHECK ("portal_applications"."status" IN ('draft','submitted','in_review','needs_info','completed','withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "portal_appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"topic" varchar(160) NOT NULL,
	"preferred_date" date NOT NULL,
	"slot" varchar(12) NOT NULL,
	"channel" varchar(8) NOT NULL,
	"status" varchar(10) DEFAULT 'requested' NOT NULL,
	"confirmed_for" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"reference" varchar(20) NOT NULL,
	"title" varchar(160) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" varchar(10) DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_cases_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
CREATE TABLE "portal_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"application_id" uuid,
	"filename" varchar(180) NOT NULL,
	"mime_type" varchar(40) NOT NULL,
	"size" integer NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"data" "bytea" NOT NULL,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"actor" varchar(8) NOT NULL,
	"from_status" varchar(12),
	"to_status" varchar(12) NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"snapshot" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"case_id" uuid,
	"sender" varchar(8) NOT NULL,
	"subject" varchar(160) NOT NULL,
	"body" text NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "portal_applications" ADD CONSTRAINT "portal_applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_applications" ADD CONSTRAINT "portal_applications_case_id_portal_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."portal_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_appointments" ADD CONSTRAINT "portal_appointments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_cases" ADD CONSTRAINT "portal_cases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_documents" ADD CONSTRAINT "portal_documents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_documents" ADD CONSTRAINT "portal_documents_case_id_portal_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."portal_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_documents" ADD CONSTRAINT "portal_documents_application_id_portal_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."portal_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_events" ADD CONSTRAINT "portal_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_events" ADD CONSTRAINT "portal_events_application_id_portal_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."portal_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_messages" ADD CONSTRAINT "portal_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_messages" ADD CONSTRAINT "portal_messages_case_id_portal_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."portal_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "portal_applications_user_idx" ON "portal_applications" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "portal_applications_status_idx" ON "portal_applications" USING btree ("status");--> statement-breakpoint
CREATE INDEX "portal_appointments_user_idx" ON "portal_appointments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "portal_cases_user_idx" ON "portal_cases" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "portal_documents_user_idx" ON "portal_documents" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "portal_events_application_idx" ON "portal_events" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE INDEX "portal_messages_user_idx" ON "portal_messages" USING btree ("user_id","created_at");