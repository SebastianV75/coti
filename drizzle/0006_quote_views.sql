ALTER TABLE "quotes" ADD COLUMN "first_viewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "last_viewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "view_count" integer DEFAULT 0;--> statement-breakpoint
-- Nobody was counting when these were sent: null is "not known", so Coti does not tell the owner "no la ha abierto".
UPDATE "quotes" SET "view_count" = NULL WHERE "status" <> 'draft';
