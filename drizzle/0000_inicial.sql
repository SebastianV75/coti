CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conceptos" (
	"negocio_id" uuid NOT NULL,
	"id" text NOT NULL,
	"orden" bigserial NOT NULL,
	"categoria" text NOT NULL,
	"concepto" text NOT NULL,
	"unidad" text NOT NULL,
	"precio" numeric(16, 2) NOT NULL,
	"costo" numeric(16, 2),
	CONSTRAINT "conceptos_negocio_id_id_pk" PRIMARY KEY("negocio_id","id")
);
--> statement-breakpoint
CREATE TABLE "corridas" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"negocio_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cotizaciones" (
	"id" text PRIMARY KEY NOT NULL,
	"negocio_id" uuid NOT NULL,
	"folio" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"enviada_at" timestamp with time zone,
	"follow_up_at" timestamp with time zone NOT NULL,
	"aceptada_at" timestamp with time zone,
	"aceptada_por_cliente" boolean DEFAULT false NOT NULL,
	"pagado_at" timestamp with time zone,
	"cliente" jsonb NOT NULL,
	"trabajo" jsonb NOT NULL,
	"items" jsonb NOT NULL,
	"steps" jsonb NOT NULL,
	"faltantes" jsonb,
	"subtotal" numeric(16, 2) NOT NULL,
	"iva" numeric(16, 2) NOT NULL,
	"total" numeric(16, 2) NOT NULL,
	"anticipo" numeric(16, 2) NOT NULL,
	"transcripcion" text NOT NULL,
	"mensaje" text NOT NULL,
	"fotos" integer NOT NULL,
	"origen" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "negocios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"nombre" text NOT NULL,
	"responsable" text DEFAULT '' NOT NULL,
	"telefono" text NOT NULL,
	"ciudad" text NOT NULL,
	"giro" text DEFAULT '' NOT NULL,
	"rfc" text DEFAULT '' NOT NULL,
	"correo" text DEFAULT '' NOT NULL,
	"condiciones_pago" text NOT NULL,
	"garantia" text NOT NULL,
	"vigencia_dias" integer NOT NULL,
	"banco" text DEFAULT '' NOT NULL,
	"clabe" text DEFAULT '' NOT NULL,
	"titular" text DEFAULT '' NOT NULL,
	"ultimo_folio" integer DEFAULT 0 NOT NULL,
	"bienvenida_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "negocios_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conceptos" ADD CONSTRAINT "conceptos_negocio_id_negocios_id_fk" FOREIGN KEY ("negocio_id") REFERENCES "public"."negocios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corridas" ADD CONSTRAINT "corridas_negocio_id_negocios_id_fk" FOREIGN KEY ("negocio_id") REFERENCES "public"."negocios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_negocio_id_negocios_id_fk" FOREIGN KEY ("negocio_id") REFERENCES "public"."negocios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negocios" ADD CONSTRAINT "negocios_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "corridas_negocio_idx" ON "corridas" USING btree ("negocio_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cotizaciones_folio_idx" ON "cotizaciones" USING btree ("negocio_id","folio");--> statement-breakpoint
CREATE INDEX "cotizaciones_fecha_idx" ON "cotizaciones" USING btree ("negocio_id","created_at");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");