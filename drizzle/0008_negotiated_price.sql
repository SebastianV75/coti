ALTER TABLE "quotes" ADD COLUMN "discount" numeric(16, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "discount_rule" jsonb;