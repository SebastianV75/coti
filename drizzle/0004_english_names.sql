-- Renames tables, columns, constraints and stored JSON keys from Spanish to English. Data is kept:
-- nothing is dropped or recreated. To undo it, see scripts/db/revert-0004.sql.
ALTER TABLE "negocios" RENAME TO "businesses";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "nombre" TO "name";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "responsable" TO "contact_name";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "telefono" TO "phone";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "ciudad" TO "city";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "giro" TO "industry";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "correo" TO "email";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "condiciones_pago" TO "payment_terms";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "garantia" TO "warranty";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "vigencia_dias" TO "validity_days";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "anticipo_pct" TO "deposit_pct";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "banco" TO "bank";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "titular" TO "account_holder";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "ultimo_folio" TO "last_folio";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME COLUMN "bienvenida_at" TO "onboarded_at";
--> statement-breakpoint
ALTER TABLE "conceptos" RENAME TO "concepts";
--> statement-breakpoint
ALTER TABLE "concepts" RENAME COLUMN "negocio_id" TO "business_id";
--> statement-breakpoint
ALTER TABLE "concepts" RENAME COLUMN "orden" TO "position";
--> statement-breakpoint
ALTER TABLE "concepts" RENAME COLUMN "categoria" TO "category";
--> statement-breakpoint
ALTER TABLE "concepts" RENAME COLUMN "concepto" TO "concept";
--> statement-breakpoint
ALTER TABLE "concepts" RENAME COLUMN "unidad" TO "unit";
--> statement-breakpoint
ALTER TABLE "concepts" RENAME COLUMN "precio" TO "price";
--> statement-breakpoint
ALTER TABLE "concepts" RENAME COLUMN "costo" TO "cost";
--> statement-breakpoint
ALTER TABLE "cotizaciones" RENAME TO "quotes";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "negocio_id" TO "business_id";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "enviada_at" TO "sent_at";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "aceptada_at" TO "accepted_at";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "aceptada_por_cliente" TO "accepted_by_client";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "pagado_at" TO "paid_at";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "cliente" TO "client";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "trabajo" TO "job";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "faltantes" TO "missing";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "anticipo" TO "deposit";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "anticipo_regla" TO "deposit_rule";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "condiciones" TO "terms";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "transcripcion" TO "transcript";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "mensaje" TO "message";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "fotos" TO "photos";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME COLUMN "origen" TO "origin";
--> statement-breakpoint
ALTER TABLE "corridas" RENAME TO "runs";
--> statement-breakpoint
ALTER TABLE "runs" RENAME COLUMN "negocio_id" TO "business_id";
--> statement-breakpoint
ALTER TABLE "suscripciones_push" RENAME TO "push_subscriptions";
--> statement-breakpoint
ALTER TABLE "push_subscriptions" RENAME COLUMN "negocio_id" TO "business_id";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME CONSTRAINT "negocios_pkey" TO "businesses_pkey";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME CONSTRAINT "negocios_user_id_unique" TO "businesses_user_id_unique";
--> statement-breakpoint
ALTER TABLE "businesses" RENAME CONSTRAINT "negocios_user_id_user_id_fk" TO "businesses_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "concepts" RENAME CONSTRAINT "conceptos_negocio_id_id_pk" TO "concepts_business_id_id_pk";
--> statement-breakpoint
ALTER TABLE "concepts" RENAME CONSTRAINT "conceptos_negocio_id_negocios_id_fk" TO "concepts_business_id_businesses_id_fk";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME CONSTRAINT "cotizaciones_pkey" TO "quotes_pkey";
--> statement-breakpoint
ALTER TABLE "quotes" RENAME CONSTRAINT "cotizaciones_negocio_id_negocios_id_fk" TO "quotes_business_id_businesses_id_fk";
--> statement-breakpoint
ALTER TABLE "runs" RENAME CONSTRAINT "corridas_pkey" TO "runs_pkey";
--> statement-breakpoint
ALTER TABLE "runs" RENAME CONSTRAINT "corridas_negocio_id_negocios_id_fk" TO "runs_business_id_businesses_id_fk";
--> statement-breakpoint
ALTER TABLE "push_subscriptions" RENAME CONSTRAINT "suscripciones_push_pkey" TO "push_subscriptions_pkey";
--> statement-breakpoint
ALTER TABLE "push_subscriptions" RENAME CONSTRAINT "suscripciones_push_negocio_id_negocios_id_fk" TO "push_subscriptions_business_id_businesses_id_fk";
--> statement-breakpoint
ALTER INDEX "cotizaciones_folio_idx" RENAME TO "quotes_folio_idx";
--> statement-breakpoint
ALTER INDEX "cotizaciones_fecha_idx" RENAME TO "quotes_created_at_idx";
--> statement-breakpoint
ALTER INDEX "corridas_negocio_idx" RENAME TO "runs_business_idx";
--> statement-breakpoint
ALTER INDEX "corridas_fecha_idx" RENAME TO "runs_created_at_idx";
--> statement-breakpoint
ALTER INDEX "suscripciones_push_negocio_idx" RENAME TO "push_subscriptions_business_idx";
--> statement-breakpoint
ALTER SEQUENCE "conceptos_orden_seq" RENAME TO "concepts_position_seq";
--> statement-breakpoint
ALTER SEQUENCE "corridas_id_seq" RENAME TO "runs_id_seq";
--> statement-breakpoint
ALTER TABLE "quotes" ALTER COLUMN "deposit_rule" SET DEFAULT '{"type":"percent","value":50}'::jsonb;
--> statement-breakpoint
CREATE FUNCTION pg_temp.coti_rename_keys(doc jsonb, names jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT coalesce(jsonb_object_agg(coalesce(names ->> key, key), value), '{}'::jsonb) FROM jsonb_each(doc)
$$;
--> statement-breakpoint
CREATE FUNCTION pg_temp.coti_map_value(doc jsonb, field text, vals jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE WHEN vals ? (doc ->> field) THEN jsonb_set(doc, ARRAY[field], vals -> (doc ->> field)) ELSE doc END
$$;
--> statement-breakpoint
UPDATE "quotes" SET
  "status" = coalesce('{"borrador": "draft", "enviada": "sent", "aceptada": "accepted", "anticipo_pagado": "deposit_paid", "perdida": "lost"}'::jsonb ->> "status", "status"),
  "origin" = coalesce('{"agente": "agent"}'::jsonb ->> "origin", "origin"),
  "client" = pg_temp.coti_rename_keys("client", '{"nombre": "name", "telefono": "phone", "direccion": "address"}'),
  "job" = pg_temp.coti_rename_keys("job", '{"oficio": "trade", "descripcion": "description", "notas": "notes", "cuando": "timing"}'),
  "terms" = pg_temp.coti_rename_keys("terms", '{"vigenciaDias": "validityDays", "condicionesPago": "paymentTerms", "garantia": "warranty"}'),
  "deposit_rule" = pg_temp.coti_map_value(pg_temp.coti_rename_keys("deposit_rule", '{"tipo": "type", "valor": "value"}'), 'type', '{"porcentaje": "percent", "monto": "amount"}'),
  "items" = (SELECT coalesce(jsonb_agg(pg_temp.coti_map_value(pg_temp.coti_rename_keys(i.doc, '{"descripcion": "description", "cantidad": "quantity", "unidad": "unit", "precioUnitario": "unitPrice", "calculo": "calculation", "fuente": "source", "costoUnitario": "unitCost"}'), 'source', '{"nota": "note", "foto": "photo", "estimado": "estimate"}') ORDER BY i.n), '[]'::jsonb) FROM jsonb_array_elements("items") WITH ORDINALITY AS i(doc, n)),
  "steps" = (SELECT coalesce(jsonb_agg(pg_temp.coti_map_value(p.doc, 'id', '{"escuchar": "listen", "mirar": "look", "entender": "understand", "precios": "prices", "calcular": "calculate", "mensaje": "message"}') ORDER BY p.n), '[]'::jsonb) FROM jsonb_array_elements("steps") WITH ORDINALITY AS p(doc, n));
--> statement-breakpoint
DROP FUNCTION pg_temp.coti_rename_keys(jsonb, jsonb);
--> statement-breakpoint
DROP FUNCTION pg_temp.coti_map_value(jsonb, text, jsonb);
