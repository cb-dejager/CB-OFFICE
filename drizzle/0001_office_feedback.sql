ALTER TABLE "orders" ADD COLUMN "service_rating" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_service_rating_range" CHECK ("orders"."service_rating" between 1 and 5);