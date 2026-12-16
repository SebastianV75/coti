ALTER TABLE "cotizaciones" ADD COLUMN "anticipo_regla" jsonb DEFAULT '{"tipo":"porcentaje","valor":50}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD COLUMN "condiciones" jsonb;--> statement-breakpoint
ALTER TABLE "negocios" ADD COLUMN "anticipo_pct" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
-- Las que ya salieron de borrador se quedan con las condiciones que su negocio tiene hoy.
UPDATE "cotizaciones" SET "condiciones" = jsonb_build_object('vigenciaDias', n."vigencia_dias", 'condicionesPago', n."condiciones_pago", 'garantia', n."garantia") FROM "negocios" n WHERE n."id" = "cotizaciones"."negocio_id" AND "cotizaciones"."status" <> 'borrador';--> statement-breakpoint
-- El texto inicial decía "50%" fijo. Solo cambia donde nadie lo editó.
UPDATE "negocios" SET "condiciones_pago" = 'Con el anticipo se programa y arranca la obra; el resto se liquida al terminar el trabajo.' WHERE "condiciones_pago" = 'Anticipo del 50% para programar y arrancar la obra; el 50% restante se liquida al terminar el trabajo.';
