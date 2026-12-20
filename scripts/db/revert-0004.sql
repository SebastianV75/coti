-- Undoes drizzle/0004_english_names.sql, keeping the data. Run it before going back to an image from
-- before that migration, with the app stopped:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/db/revert-0004.sql
BEGIN;
CREATE FUNCTION pg_temp.coti_rename_keys(doc jsonb, names jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT coalesce(jsonb_object_agg(coalesce(names ->> key, key), value), '{}'::jsonb) FROM jsonb_each(doc)
$$;
CREATE FUNCTION pg_temp.coti_map_value(doc jsonb, field text, vals jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE WHEN vals ? (doc ->> field) THEN jsonb_set(doc, ARRAY[field], vals -> (doc ->> field)) ELSE doc END
$$;
UPDATE "quotes" SET
  "status" = coalesce('{"draft": "borrador", "sent": "enviada", "accepted": "aceptada", "deposit_paid": "anticipo_pagado", "lost": "perdida"}'::jsonb ->> "status", "status"),
  "origin" = coalesce('{"agent": "agente"}'::jsonb ->> "origin", "origin"),
  "client" = pg_temp.coti_rename_keys("client", '{"name": "nombre", "phone": "telefono", "address": "direccion"}'),
  "job" = pg_temp.coti_rename_keys("job", '{"trade": "oficio", "description": "descripcion", "notes": "notas", "timing": "cuando"}'),
  "terms" = pg_temp.coti_rename_keys("terms", '{"validityDays": "vigenciaDias", "paymentTerms": "condicionesPago", "warranty": "garantia"}'),
  "deposit_rule" = pg_temp.coti_map_value(pg_temp.coti_rename_keys("deposit_rule", '{"type": "tipo", "value": "valor"}'), 'tipo', '{"percent": "porcentaje", "amount": "monto"}'),
  "items" = (SELECT coalesce(jsonb_agg(pg_temp.coti_map_value(pg_temp.coti_rename_keys(i.doc, '{"description": "descripcion", "quantity": "cantidad", "unit": "unidad", "unitPrice": "precioUnitario", "calculation": "calculo", "source": "fuente", "unitCost": "costoUnitario"}'), 'fuente', '{"note": "nota", "photo": "foto", "estimate": "estimado"}') ORDER BY i.n), '[]'::jsonb) FROM jsonb_array_elements("items") WITH ORDINALITY AS i(doc, n)),
  "steps" = (SELECT coalesce(jsonb_agg(pg_temp.coti_map_value(p.doc, 'id', '{"listen": "escuchar", "look": "mirar", "understand": "entender", "prices": "precios", "calculate": "calcular", "message": "mensaje"}') ORDER BY p.n), '[]'::jsonb) FROM jsonb_array_elements("steps") WITH ORDINALITY AS p(doc, n));
DROP FUNCTION pg_temp.coti_rename_keys(jsonb, jsonb);
DROP FUNCTION pg_temp.coti_map_value(jsonb, text, jsonb);
ALTER TABLE "quotes" ALTER COLUMN "deposit_rule" SET DEFAULT '{"tipo":"porcentaje","valor":50}'::jsonb;
ALTER SEQUENCE "concepts_position_seq" RENAME TO "conceptos_orden_seq";
ALTER SEQUENCE "runs_id_seq" RENAME TO "corridas_id_seq";
ALTER INDEX "quotes_folio_idx" RENAME TO "cotizaciones_folio_idx";
ALTER INDEX "quotes_created_at_idx" RENAME TO "cotizaciones_fecha_idx";
ALTER INDEX "runs_business_idx" RENAME TO "corridas_negocio_idx";
ALTER INDEX "runs_created_at_idx" RENAME TO "corridas_fecha_idx";
ALTER INDEX "push_subscriptions_business_idx" RENAME TO "suscripciones_push_negocio_idx";
ALTER TABLE "businesses" RENAME CONSTRAINT "businesses_pkey" TO "negocios_pkey";
ALTER TABLE "businesses" RENAME CONSTRAINT "businesses_user_id_unique" TO "negocios_user_id_unique";
ALTER TABLE "businesses" RENAME CONSTRAINT "businesses_user_id_user_id_fk" TO "negocios_user_id_user_id_fk";
ALTER TABLE "concepts" RENAME CONSTRAINT "concepts_business_id_id_pk" TO "conceptos_negocio_id_id_pk";
ALTER TABLE "concepts" RENAME CONSTRAINT "concepts_business_id_businesses_id_fk" TO "conceptos_negocio_id_negocios_id_fk";
ALTER TABLE "quotes" RENAME CONSTRAINT "quotes_pkey" TO "cotizaciones_pkey";
ALTER TABLE "quotes" RENAME CONSTRAINT "quotes_business_id_businesses_id_fk" TO "cotizaciones_negocio_id_negocios_id_fk";
ALTER TABLE "runs" RENAME CONSTRAINT "runs_pkey" TO "corridas_pkey";
ALTER TABLE "runs" RENAME CONSTRAINT "runs_business_id_businesses_id_fk" TO "corridas_negocio_id_negocios_id_fk";
ALTER TABLE "push_subscriptions" RENAME CONSTRAINT "push_subscriptions_pkey" TO "suscripciones_push_pkey";
ALTER TABLE "push_subscriptions" RENAME CONSTRAINT "push_subscriptions_business_id_businesses_id_fk" TO "suscripciones_push_negocio_id_negocios_id_fk";
ALTER TABLE "businesses" RENAME COLUMN "name" TO "nombre";
ALTER TABLE "businesses" RENAME COLUMN "contact_name" TO "responsable";
ALTER TABLE "businesses" RENAME COLUMN "phone" TO "telefono";
ALTER TABLE "businesses" RENAME COLUMN "city" TO "ciudad";
ALTER TABLE "businesses" RENAME COLUMN "industry" TO "giro";
ALTER TABLE "businesses" RENAME COLUMN "email" TO "correo";
ALTER TABLE "businesses" RENAME COLUMN "payment_terms" TO "condiciones_pago";
ALTER TABLE "businesses" RENAME COLUMN "warranty" TO "garantia";
ALTER TABLE "businesses" RENAME COLUMN "validity_days" TO "vigencia_dias";
ALTER TABLE "businesses" RENAME COLUMN "deposit_pct" TO "anticipo_pct";
ALTER TABLE "businesses" RENAME COLUMN "bank" TO "banco";
ALTER TABLE "businesses" RENAME COLUMN "account_holder" TO "titular";
ALTER TABLE "businesses" RENAME COLUMN "last_folio" TO "ultimo_folio";
ALTER TABLE "businesses" RENAME COLUMN "onboarded_at" TO "bienvenida_at";
ALTER TABLE "businesses" RENAME TO "negocios";
ALTER TABLE "concepts" RENAME COLUMN "business_id" TO "negocio_id";
ALTER TABLE "concepts" RENAME COLUMN "position" TO "orden";
ALTER TABLE "concepts" RENAME COLUMN "category" TO "categoria";
ALTER TABLE "concepts" RENAME COLUMN "concept" TO "concepto";
ALTER TABLE "concepts" RENAME COLUMN "unit" TO "unidad";
ALTER TABLE "concepts" RENAME COLUMN "price" TO "precio";
ALTER TABLE "concepts" RENAME COLUMN "cost" TO "costo";
ALTER TABLE "concepts" RENAME TO "conceptos";
ALTER TABLE "quotes" RENAME COLUMN "business_id" TO "negocio_id";
ALTER TABLE "quotes" RENAME COLUMN "sent_at" TO "enviada_at";
ALTER TABLE "quotes" RENAME COLUMN "accepted_at" TO "aceptada_at";
ALTER TABLE "quotes" RENAME COLUMN "accepted_by_client" TO "aceptada_por_cliente";
ALTER TABLE "quotes" RENAME COLUMN "paid_at" TO "pagado_at";
ALTER TABLE "quotes" RENAME COLUMN "client" TO "cliente";
ALTER TABLE "quotes" RENAME COLUMN "job" TO "trabajo";
ALTER TABLE "quotes" RENAME COLUMN "missing" TO "faltantes";
ALTER TABLE "quotes" RENAME COLUMN "deposit" TO "anticipo";
ALTER TABLE "quotes" RENAME COLUMN "deposit_rule" TO "anticipo_regla";
ALTER TABLE "quotes" RENAME COLUMN "terms" TO "condiciones";
ALTER TABLE "quotes" RENAME COLUMN "transcript" TO "transcripcion";
ALTER TABLE "quotes" RENAME COLUMN "message" TO "mensaje";
ALTER TABLE "quotes" RENAME COLUMN "photos" TO "fotos";
ALTER TABLE "quotes" RENAME COLUMN "origin" TO "origen";
ALTER TABLE "quotes" RENAME TO "cotizaciones";
ALTER TABLE "runs" RENAME COLUMN "business_id" TO "negocio_id";
ALTER TABLE "runs" RENAME TO "corridas";
ALTER TABLE "push_subscriptions" RENAME COLUMN "business_id" TO "negocio_id";
ALTER TABLE "push_subscriptions" RENAME TO "suscripciones_push";
-- Lets the migration run again when the new version is deployed.
DELETE FROM "drizzle"."__drizzle_migrations" WHERE "created_at" = 1797725193598;
COMMIT;
