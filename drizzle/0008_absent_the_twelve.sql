ALTER TABLE "orders" ADD COLUMN "barcode" varchar(40);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "label_status" varchar(20);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "label" jsonb;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_barcode_unique" UNIQUE("barcode");