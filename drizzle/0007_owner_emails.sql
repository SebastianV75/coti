ALTER TABLE "businesses" ADD COLUMN "email_notices" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "deposit_reported_at" timestamp with time zone;