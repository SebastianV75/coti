CREATE TABLE "quote_extras" (
	"quote_id" text NOT NULL,
	"id" text NOT NULL,
	"business_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"concept" text NOT NULL,
	"base" numeric(16, 2) NOT NULL,
	"iva" numeric(16, 2) NOT NULL,
	"total" numeric(16, 2) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"client_accepted_at" timestamp with time zone,
	"verbally_accepted_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "quote_extras_quote_id_id_pk" PRIMARY KEY("quote_id","id")
);
--> statement-breakpoint
ALTER TABLE "quote_extras" ADD CONSTRAINT "quote_extras_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote_extras" ADD CONSTRAINT "quote_extras_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "quote_extras_number_idx" ON "quote_extras" USING btree ("quote_id","number");--> statement-breakpoint
CREATE INDEX "quote_extras_business_idx" ON "quote_extras" USING btree ("business_id");