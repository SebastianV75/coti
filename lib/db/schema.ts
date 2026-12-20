import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { AgentStep, DepositRule, Terms, LineItem, Quote } from "../types";

/**
 * Tablas de Coti en Postgres. Los cambios se hacen aquí y luego `pnpm db:generar`
 * escribe la migración en `drizzle/`; se aplican solas al arrancar (lib/db/migrate.ts).
 *
 * Todo lo de un negocio lleva `negocio_id`: ninguna consulta de las tiendas
 * (lib/*-store.ts) se hace sin él, salvo leer una cotización por su link público.
 */

const date = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const money = (name: string) => numeric(name, { precision: 16, scale: 2, mode: "number" });

/* ---------- Cuentas (los nombres de columnas los pide Better Auth) ---------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: date("created_at").notNull().defaultNow(),
  updatedAt: date("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: date("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: date("created_at").notNull().defaultNow(),
    updatedAt: date("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: date("access_token_expires_at"),
    refreshTokenExpiresAt: date("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: date("created_at").notNull().defaultNow(),
    updatedAt: date("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: date("expires_at").notNull(),
    createdAt: date("created_at").notNull().defaultNow(),
    updatedAt: date("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)]
);

/* ---------- Negocio ---------- */

export const businesses = pgTable("negocios", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Un negocio por cuenta. */
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("nombre").notNull(),
  contactName: text("responsable").notNull().default(""),
  phone: text("telefono").notNull(),
  city: text("ciudad").notNull(),
  industry: text("giro").notNull().default(""),
  rfc: text("rfc").notNull().default(""),
  email: text("correo").notNull().default(""),
  paymentTerms: text("condiciones_pago").notNull(),
  warranty: text("garantia").notNull(),
  validityDays: integer("vigencia_dias").notNull(),
  depositPct: integer("anticipo_pct").notNull().default(50),
  /** Datos para que el cliente deposite el anticipo. Vacíos: la página del cliente no los muestra. */
  bank: text("banco").notNull().default(""),
  clabe: text("clabe").notNull().default(""),
  accountHolder: text("titular").notNull().default(""),
  /** Último número de folio usado. Se incrementa en la misma sentencia que lo lee. */
  lastFolio: integer("ultimo_folio").notNull().default(0),
  /** Cuándo terminó los primeros pasos. Sin fecha, la app lo lleva a /bienvenida. */
  onboardedAt: date("bienvenida_at"),
  createdAt: date("created_at").notNull().defaultNow(),
});

export const concepts = pgTable(
  "conceptos",
  {
    businessId: uuid("negocio_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    /** Conserva el orden en que se guardaron. */
    position: bigserial("orden", { mode: "number" }).notNull(),
    category: text("categoria").notNull(),
    concept: text("concepto").notNull(),
    unit: text("unidad").notNull(),
    price: money("precio").notNull(),
    cost: money("costo"),
  },
  (t) => [primaryKey({ columns: [t.businessId, t.id] })]
);

export const quotes = pgTable(
  "cotizaciones",
  {
    /** UUID al azar: también es el secreto del link del cliente (/pagar/<id>). */
    id: text("id").primaryKey(),
    businessId: uuid("negocio_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    folio: text("folio").notNull(),
    status: text("status").$type<Quote["status"]>().notNull(),
    createdAt: date("created_at").notNull(),
    sentAt: date("enviada_at"),
    followUpAt: date("follow_up_at").notNull(),
    acceptedAt: date("aceptada_at"),
    /** La aceptó el cliente desde su link (y no el dueño desde la app). */
    acceptedByClient: boolean("aceptada_por_cliente").notNull().default(false),
    paidAt: date("pagado_at"),
    client: jsonb("cliente").$type<Quote["client"]>().notNull(),
    job: jsonb("trabajo").$type<Quote["job"]>().notNull(),
    items: jsonb("items").$type<LineItem[]>().notNull(),
    steps: jsonb("steps").$type<AgentStep[]>().notNull(),
    missing: jsonb("faltantes").$type<string[]>(),
    subtotal: money("subtotal").notNull(),
    iva: money("iva").notNull(),
    total: money("total").notNull(),
    deposit: money("anticipo").notNull(),
    depositRule: jsonb("anticipo_regla").$type<DepositRule>().notNull().default({ type: "percent", value: 50 }),
    /** Copia de las condiciones del negocio. Vacía en los borradores. */
    terms: jsonb("condiciones").$type<Terms>(),
    transcript: text("transcripcion").notNull(),
    message: text("mensaje").notNull(),
    photos: integer("fotos").notNull(),
    origin: text("origen").$type<Quote["origin"]>().notNull(),
  },
  (t) => [
    uniqueIndex("cotizaciones_folio_idx").on(t.businessId, t.folio),
    index("cotizaciones_fecha_idx").on(t.businessId, t.createdAt),
  ]
);

/** Una fila por cotización armada con IA: el tope por negocio sobrevive a los reinicios. */
export const agentRuns = pgTable(
  "corridas",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    businessId: uuid("negocio_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    createdAt: date("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("corridas_negocio_idx").on(t.businessId, t.createdAt),
    // El tope de gasto lee las corridas de las últimas 24 horas de toda la app; sin este índice
    // recorre la tabla completa, que crece con cada cotización y no se limpia.
    index("corridas_fecha_idx").on(t.createdAt),
  ]
);

/**
 * Equipos donde el dueño activó los avisos push (lib/notifications.ts). El `endpoint` lo da el navegador y
 * es único por equipo: volver a activarlos, aun desde otra cuenta, reemplaza la fila.
 */
export const pushSubscriptions = pgTable(
  "suscripciones_push",
  {
    endpoint: text("endpoint").primaryKey(),
    businessId: uuid("negocio_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: date("created_at").notNull().defaultNow(),
  },
  (t) => [index("suscripciones_push_negocio_idx").on(t.businessId, t.createdAt)]
);
