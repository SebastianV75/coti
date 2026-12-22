ALTER TABLE "quotes" ADD COLUMN "starts_on" date;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "history" jsonb;