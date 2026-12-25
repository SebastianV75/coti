import {
  bigint,
  bigserial,
  boolean,
  date as calendarDay,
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
import type { AgentStep, DepositRule, DiscountRule, Terms, LineItem, Quote, QuoteEvent } from "../types";

/**
 * Coti tables in Postgres. Changes are made here and then `pnpm db:generate`
 * writes the migration in `drizzle/`; they are applied automatically on startup (lib/db/migrate.ts).
 *
 * Everything belonging to a business carries `business_id`: no query from the stores
 * (lib/*-store.ts) is made without it, except reading a quote by its public link.
 */

const date = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const money = (name: string) => numeric(name, { precision: 16, scale: 2, mode: "number" });

/* ---------- Accounts (the column names are required by Better Auth) ---------- */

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

/* ---------- Business ---------- */

export const businesses = pgTable("businesses", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** One business per account. */
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  contactName: text("contact_name").notNull().default(""),
  phone: text("phone").notNull(),
  city: text("city").notNull(),
  industry: text("industry").notNull().default(""),
  rfc: text("rfc").notNull().default(""),
  email: text("email").notNull().default(""),
  paymentTerms: text("payment_terms").notNull(),
  warranty: text("warranty").notNull(),
  validityDays: integer("validity_days").notNull(),
  depositPct: integer("deposit_pct").notNull().default(50),
  /** Data for the client to pay the deposit. Empty: the client page does not show them. */
  bank: text("bank").notNull().default(""),
  clabe: text("clabe").notNull().default(""),
  accountHolder: text("account_holder").notNull().default(""),
  /** Last folio number used. It is incremented in the same statement that reads it. */
  lastFolio: integer("last_folio").notNull().default(0),
  /** When it finished the first steps. Without a date, the app takes it to /bienvenida. */
  onboardedAt: date("onboarded_at"),
  /** Emails about what the client does (lib/owner-notices.ts). They go to the account's email, not to `email`. */
  emailNotices: boolean("email_notices").notNull().default(true),
  createdAt: date("created_at").notNull().defaultNow(),
});

export const concepts = pgTable(
  "concepts",
  {
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    /** Keeps the order in which they were saved. */
    position: bigserial("position", { mode: "number" }).notNull(),
    category: text("category").notNull(),
    concept: text("concept").notNull(),
    unit: text("unit").notNull(),
    price: money("price").notNull(),
    cost: money("cost"),
  },
  (t) => [
    primaryKey({ columns: [t.businessId, t.id] }),
    index("concepts_business_position_idx").on(t.businessId, t.position),
  ]
);

export const quotes = pgTable(
  "quotes",
  {
    /** Random UUID: it is also the secret of the client link (/pagar/<id>). */
    id: text("id").primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    folio: text("folio").notNull(),
    status: text("status").$type<Quote["status"]>().notNull(),
    createdAt: date("created_at").notNull(),
    sentAt: date("sent_at"),
    followUpAt: date("follow_up_at").notNull(),
    acceptedAt: date("accepted_at"),
    /** The client accepted it from their link (and not the owner from the app). */
    acceptedByClient: boolean("accepted_by_client").notNull().default(false),
    paidAt: date("paid_at"),
    /** Day the job starts: a day of the calendar, without a time or a time zone. */
    startsOn: calendarDay("starts_on", { mode: "string" }),
    finishedAt: date("finished_at"),
    closedAt: date("closed_at"),
    /** What happened to it (lib/job-progress.ts). Empty until its status changes for the first time. */
    history: jsonb("history").$type<QuoteEvent[]>(),
    /** The client says they made the deposit. The owner is told once per acceptance; it is never proof of payment. */
    depositReportedAt: date("deposit_reported_at"),
    /** The client's visits to their link: only when, and how many since it was last sent. A null count is not known: nobody was counting. */
    firstViewedAt: date("first_viewed_at"),
    lastViewedAt: date("last_viewed_at"),
    viewCount: integer("view_count"),
    client: jsonb("client").$type<Quote["client"]>().notNull(),
    job: jsonb("job").$type<Quote["job"]>().notNull(),
    items: jsonb("items").$type<LineItem[]>().notNull(),
    steps: jsonb("steps").$type<AgentStep[]>().notNull(),
    missing: jsonb("missing").$type<string[]>(),
    subtotal: money("subtotal").notNull(),
    /** Taken off the subtotal, before IVA (lib/discount.ts). Without a rule there is no discount. */
    discount: money("discount").notNull().default(0),
    discountRule: jsonb("discount_rule").$type<DiscountRule>(),
    iva: money("iva").notNull(),
    total: money("total").notNull(),
    deposit: money("deposit").notNull(),
    depositRule: jsonb("deposit_rule").$type<DepositRule>().notNull().default({ type: "percent", value: 50 }),
    /** Copy of the business's terms. Empty on drafts. */
    terms: jsonb("terms").$type<Terms>(),
    transcript: text("transcript").notNull(),
    message: text("message").notNull(),
    photos: integer("photos").notNull(),
    origin: text("origin").$type<Quote["origin"]>().notNull(),
  },
  (t) => [
    uniqueIndex("quotes_folio_idx").on(t.businessId, t.folio),
    index("quotes_created_at_idx").on(t.businessId, t.createdAt),
  ]
);

/**
 * Work added once the quote was accepted (lib/extras.ts). Each one has its own price and its own acceptance: the quote
 * the client accepted never changes. Concept and amounts are written once; a wrong one is cancelled and sent again.
 */
export const quoteExtras = pgTable(
  "quote_extras",
  {
    quoteId: text("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    /** Chosen by whoever creates it, so sending it twice saves one. Only unique within its quote. */
    id: text("id").notNull(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    /** "Extra 1", "Extra 2"… A number is never used again, not even after removing its extra. */
    number: integer("number").notNull(),
    concept: text("concept").notNull(),
    base: money("base").notNull(),
    iva: money("iva").notNull(),
    /** What the owner wrote and the client pays: IVA included. */
    total: money("total").notNull(),
    createdAt: date("created_at").notNull(),
    /** The client accepted it in their link. */
    clientAcceptedAt: date("client_accepted_at"),
    /** The owner says the client accepted it in person. Kept apart: it is never shown as accepted by the client. */
    verballyAcceptedAt: date("verbally_accepted_at"),
    /** Cancelled or, if nobody had accepted it, removed. */
    cancelledAt: date("cancelled_at"),
  },
  (t) => [
    primaryKey({ columns: [t.quoteId, t.id] }),
    uniqueIndex("quote_extras_number_idx").on(t.quoteId, t.number),
    index("quote_extras_business_idx").on(t.businessId),
  ]
);

/** One row per quote built with AI: the per-business cap survives restarts. */
export const runs = pgTable(
  "runs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    createdAt: date("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("runs_business_idx").on(t.businessId, t.createdAt),
    // The spending cap reads the runs of the last 24 hours across the whole app; without this index
    // it scans the full table (reserveRun deletes runs older than two days now and then).
    index("runs_created_at_idx").on(t.createdAt),
  ]
);

/**
 * Devices where the owner turned on push notifications (lib/notifications.ts). The `endpoint` is given by the browser and
 * is unique per device: turning them on again, even from another account, replaces the row.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    endpoint: text("endpoint").primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: date("created_at").notNull().defaultNow(),
  },
  (t) => [index("push_subscriptions_business_idx").on(t.businessId, t.createdAt)]
);

/**
 * Counters of the usage limits (lib/security/postgres-rate-store.ts): one row per limit and who it applies to. They do not
 * belong to a business: most are counted before knowing who is asking.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    /** Keyed hash (BETTER_AUTH_SECRET) of the limit and who it applies to: the email or IP cannot be read from it. */
    key: text("key").primaryKey(),
    /** Start of the current window, in milliseconds since 1970. */
    windowStart: bigint("window_start", { mode: "number" }).notNull(),
    count: integer("count").notNull(),
    /** Count of the window right before: it still weighs in the current one. */
    prevCount: integer("prev_count").notNull(),
    /** From here on the row no longer weighs in any window and can be deleted. */
    expiresAt: date("expires_at").notNull(),
  },
  (t) => [index("rate_limits_expires_at_idx").on(t.expiresAt)]
);
