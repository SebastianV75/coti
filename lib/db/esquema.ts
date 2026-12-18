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
import type { AgentStep, AnticipoRegla, Condiciones, LineItem, Quote } from "../types";

/**
 * Tablas de Coti en Postgres. Los cambios se hacen aquí y luego `pnpm db:generar`
 * escribe la migración en `drizzle/`; se aplican solas al arrancar (lib/db/migrar.ts).
 *
 * Todo lo de un negocio lleva `negocio_id`: ninguna consulta de las tiendas
 * (lib/*-store.ts) se hace sin él, salvo leer una cotización por su link público.
 */

const fecha = (nombre: string) => timestamp(nombre, { withTimezone: true, mode: "date" });
const dinero = (nombre: string) => numeric(nombre, { precision: 16, scale: 2, mode: "number" });

/* ---------- Cuentas (los nombres de columnas los pide Better Auth) ---------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: fecha("created_at").notNull().defaultNow(),
  updatedAt: fecha("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: fecha("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: fecha("created_at").notNull().defaultNow(),
    updatedAt: fecha("updated_at").notNull().defaultNow(),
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
    accessTokenExpiresAt: fecha("access_token_expires_at"),
    refreshTokenExpiresAt: fecha("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: fecha("created_at").notNull().defaultNow(),
    updatedAt: fecha("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: fecha("expires_at").notNull(),
    createdAt: fecha("created_at").notNull().defaultNow(),
    updatedAt: fecha("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)]
);

/* ---------- Negocio ---------- */

export const negocios = pgTable("negocios", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Un negocio por cuenta. */
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  nombre: text("nombre").notNull(),
  responsable: text("responsable").notNull().default(""),
  telefono: text("telefono").notNull(),
  ciudad: text("ciudad").notNull(),
  giro: text("giro").notNull().default(""),
  rfc: text("rfc").notNull().default(""),
  correo: text("correo").notNull().default(""),
  condicionesPago: text("condiciones_pago").notNull(),
  garantia: text("garantia").notNull(),
  vigenciaDias: integer("vigencia_dias").notNull(),
  anticipoPct: integer("anticipo_pct").notNull().default(50),
  /** Datos para que el cliente deposite el anticipo. Vacíos: la página del cliente no los muestra. */
  banco: text("banco").notNull().default(""),
  clabe: text("clabe").notNull().default(""),
  titular: text("titular").notNull().default(""),
  /** Último número de folio usado. Se incrementa en la misma sentencia que lo lee. */
  ultimoFolio: integer("ultimo_folio").notNull().default(0),
  /** Cuándo terminó los primeros pasos. Sin fecha, la app lo lleva a /bienvenida. */
  bienvenidaAt: fecha("bienvenida_at"),
  createdAt: fecha("created_at").notNull().defaultNow(),
});

export const conceptos = pgTable(
  "conceptos",
  {
    negocioId: uuid("negocio_id")
      .notNull()
      .references(() => negocios.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    /** Conserva el orden en que se guardaron. */
    orden: bigserial("orden", { mode: "number" }).notNull(),
    categoria: text("categoria").notNull(),
    concepto: text("concepto").notNull(),
    unidad: text("unidad").notNull(),
    precio: dinero("precio").notNull(),
    costo: dinero("costo"),
  },
  (t) => [primaryKey({ columns: [t.negocioId, t.id] })]
);

export const cotizaciones = pgTable(
  "cotizaciones",
  {
    /** UUID al azar: también es el secreto del link del cliente (/pagar/<id>). */
    id: text("id").primaryKey(),
    negocioId: uuid("negocio_id")
      .notNull()
      .references(() => negocios.id, { onDelete: "cascade" }),
    folio: text("folio").notNull(),
    status: text("status").$type<Quote["status"]>().notNull(),
    createdAt: fecha("created_at").notNull(),
    enviadaAt: fecha("enviada_at"),
    followUpAt: fecha("follow_up_at").notNull(),
    aceptadaAt: fecha("aceptada_at"),
    /** La aceptó el cliente desde su link (y no el dueño desde la app). */
    aceptadaPorCliente: boolean("aceptada_por_cliente").notNull().default(false),
    pagadoAt: fecha("pagado_at"),
    cliente: jsonb("cliente").$type<Quote["cliente"]>().notNull(),
    trabajo: jsonb("trabajo").$type<Quote["trabajo"]>().notNull(),
    items: jsonb("items").$type<LineItem[]>().notNull(),
    steps: jsonb("steps").$type<AgentStep[]>().notNull(),
    faltantes: jsonb("faltantes").$type<string[]>(),
    subtotal: dinero("subtotal").notNull(),
    iva: dinero("iva").notNull(),
    total: dinero("total").notNull(),
    anticipo: dinero("anticipo").notNull(),
    anticipoRegla: jsonb("anticipo_regla").$type<AnticipoRegla>().notNull().default({ tipo: "porcentaje", valor: 50 }),
    /** Copia de las condiciones del negocio. Vacía en los borradores. */
    condiciones: jsonb("condiciones").$type<Condiciones>(),
    transcripcion: text("transcripcion").notNull(),
    mensaje: text("mensaje").notNull(),
    fotos: integer("fotos").notNull(),
    origen: text("origen").$type<Quote["origen"]>().notNull(),
  },
  (t) => [
    uniqueIndex("cotizaciones_folio_idx").on(t.negocioId, t.folio),
    index("cotizaciones_fecha_idx").on(t.negocioId, t.createdAt),
  ]
);

/** Una fila por cotización armada con IA: el tope por negocio sobrevive a los reinicios. */
export const corridas = pgTable(
  "corridas",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    negocioId: uuid("negocio_id")
      .notNull()
      .references(() => negocios.id, { onDelete: "cascade" }),
    createdAt: fecha("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("corridas_negocio_idx").on(t.negocioId, t.createdAt),
    // El tope de gasto lee las corridas de las últimas 24 horas de toda la app; sin este índice
    // recorre la tabla completa, que crece con cada cotización y no se limpia.
    index("corridas_fecha_idx").on(t.createdAt),
  ]
);

/**
 * Equipos donde el dueño activó los avisos push (lib/avisos.ts). El `endpoint` lo da el navegador y
 * es único por equipo: volver a activarlos, aun desde otra cuenta, reemplaza la fila.
 */
export const suscripcionesPush = pgTable(
  "suscripciones_push",
  {
    endpoint: text("endpoint").primaryKey(),
    negocioId: uuid("negocio_id")
      .notNull()
      .references(() => negocios.id, { onDelete: "cascade" }),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: fecha("created_at").notNull().defaultNow(),
  },
  (t) => [index("suscripciones_push_negocio_idx").on(t.negocioId, t.createdAt)]
);
