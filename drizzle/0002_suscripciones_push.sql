CREATE TABLE "suscripciones_push" (
	"endpoint" text PRIMARY KEY NOT NULL,
	"negocio_id" uuid NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "suscripciones_push" ADD CONSTRAINT "suscripciones_push_negocio_id_negocios_id_fk" FOREIGN KEY ("negocio_id") REFERENCES "public"."negocios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "suscripciones_push_negocio_idx" ON "suscripciones_push" USING btree ("negocio_id","created_at");