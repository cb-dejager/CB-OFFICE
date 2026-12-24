CREATE TABLE "shipment_tracking_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"tracking_code" varchar(60) NOT NULL,
	"status" varchar(40) NOT NULL,
	"raw_status" varchar(120) NOT NULL,
	"detail" varchar(400),
	"occurred_at" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"event_key" varchar(200) NOT NULL,
	CONSTRAINT "shipment_tracking_events_event_key_unique" UNIQUE("event_key"),
	CONSTRAINT "shipment_tracking_events_status_check" CHECK ("shipment_tracking_events"."status" IN ('unknown','accepted','in_transit','out_for_delivery','delivered','returned','exception'))
);
--> statement-breakpoint
ALTER TABLE "communication_email_outbox" DROP CONSTRAINT "communication_email_outbox_kind_check";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "tracking_status" varchar(40);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "tracking_status_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "last_tracked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipment_tracking_events" ADD CONSTRAINT "shipment_tracking_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipment_tracking_events_order_idx" ON "shipment_tracking_events" USING btree ("order_id","occurred_at");--> statement-breakpoint
ALTER TABLE "communication_email_outbox" ADD CONSTRAINT "communication_email_outbox_kind_check" CHECK ("communication_email_outbox"."kind" IN ('welcome', 'shipment_sent', 'shipment_status', 'marketing_confirmation', 'tips', 'campaign'));