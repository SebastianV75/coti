import { createHash, randomUUID } from "crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "fs";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { getAuth } from "@/lib/auth";
import type { BusinessProfile } from "@/lib/business";
import { saveBusiness, finishOnboarding } from "@/lib/business-store";
import { CATALOG } from "@/lib/catalog";
import { getDb, setDb, type Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { getQuote, getPublicQuote, insertQuote, clientVersion } from "@/lib/quote-store";
import * as aceptarRoute from "@/app/api/pagar/[id]/aceptar/route";
import type { Quote } from "@/lib/types";

export const BASE = "http://localhost:3000";

export const BUSINESS: BusinessProfile = {
  name: "Impermeabilizaciones Valenzuela",
  contactName: "Sebastián Valenzuela",
  phone: "33 3615 2048",
  city: "Guadalajara, Jalisco",
  industry: "",
  rfc: "",
  email: "",
  validityDays: 15,
  depositPct: 50,
  paymentTerms: "Anticipo del 50% para arrancar; el 50% restante al terminar.",
  warranty: "12 meses en mano de obra.",
  bank: "",
  clabe: "",
  accountHolder: "",
};

/** What the agent needs from the business: its profile and the example catalog. */
export const CONTEXT = { business: BUSINESS, catalog: CATALOG };

export type Account = { userId: string; businessId: string; email: string; cookie: string };

/** Signs in with a code, as in the app: the first time it creates the account. Returns the cookie. */
export async function signIn(email: string): Promise<{ userId: string; cookie: string }> {
  const auth = getAuth();
  const otp = await auth.api.createVerificationOTP({ body: { email: email, type: "sign-in" } });
  const { headers, response } = await auth.api.signInEmailOTP({ body: { email: email, otp }, returnHeaders: true });
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { userId: response.user.id, cookie };
}

/** Account with its business and the 15 example concepts, with the ids of `CATALOG`. */
export async function createAccount(email: string, { prices = true } = {}): Promise<Account> {
  const { userId, cookie } = await signIn(email);
  const business = await saveBusiness(userId, BUSINESS);
  await finishOnboarding(business.id);
  if (prices) await getDb().insert(schema.concepts).values(CATALOG.map((p) => ({ ...p, businessId: business.id })));
  return { userId, businessId: business.id, email, cookie };
}

/** The account the current test works with. */
let current: Account | null = null;
export function account(): Account {
  if (!current) throw new Error("setupDb() is missing in this test");
  return current;
}

const MIGRATIONS = path.join(process.cwd(), "drizzle");

/** Identifies a saved database: the migrations and the PGlite version. If either changes, it is created again. */
function databaseKey(): string {
  const hash = createHash("sha256").update(readFileSync(path.join(process.cwd(), "node_modules/@electric-sql/pglite/package.json")));
  for (const f of readdirSync(MIGRATIONS, { recursive: true, encoding: "utf8" }).sort()) {
    if (/\.(sql|json)$/.test(f)) hash.update(f).update(readFileSync(path.join(MIGRATIONS, f)));
  }
  return hash.digest("hex").slice(0, 16);
}

/**
 * Empty in-memory Postgres with the migrations applied. Creating one takes about four times more processor than loading a
 * saved one, and each test file needs its own, so the first one is saved in node_modules/.cache. If the saved one cannot
 * be read or written, the tests go on with a new one.
 */
async function migratedDb(): Promise<PGlite> {
  const key = databaseKey();
  const dir = path.join(process.cwd(), "node_modules/.cache/coti-unit-db");
  const file = path.join(dir, `${key}.tar`);
  try {
    return await PGlite.create({ loadDataDir: new Blob([readFileSync(file)]) });
  } catch {
    // Not saved yet, or damaged: the new one replaces it.
  }

  const client = await PGlite.create();
  await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
  // Several files may get here at once: each writes its own and the rename leaves a complete one.
  const own = `${file}.${randomUUID()}`;
  try {
    const data = Buffer.from(await (await client.dumpDataDir("none")).arrayBuffer());
    // If a migration changed meanwhile, this database does not match its key.
    if (databaseKey() !== key) return client;
    mkdirSync(dir, { recursive: true });
    writeFileSync(own, data);
    renameSync(own, file);
  } catch {
    try {
      rmSync(own, { force: true });
    } catch {
      // Without access to the folder there is nothing to remove.
    }
  }
  return client;
}

/**
 * In-memory Postgres (PGlite) with the real migrations, and without an Anthropic key (demo mode).
 * Each test starts with a single account, with no quotes.
 *
 * PGlite has a single connection, so nothing really happens at once. With `UNIT_DATABASE_URL` it uses that Postgres
 * instead. Every test empties it, so its name has to end in `_unit`; run one file at a time.
 */
export function setupDb(opts: { prices?: boolean } = {}): void {
  let client: PGlite | Pool;
  const prevKey = process.env.ANTHROPIC_API_KEY;

  beforeAll(async () => {
    const url = process.env.UNIT_DATABASE_URL;
    if (url) {
      if (!new URL(url).pathname.endsWith("_unit")) throw new Error("The name of the UNIT_DATABASE_URL database must end in _unit: the tests empty it.");
      const db = drizzlePg((client = new Pool({ connectionString: url, max: 10 })), { schema });
      await migratePg(db, { migrationsFolder: MIGRATIONS });
      return setDb(db);
    }
    const db = drizzle((client = await migratedDb()), { schema });
    setDb(db as unknown as Db);
  }, 60_000);

  beforeEach(async () => {
    delete process.env.ANTHROPIC_API_KEY;
    await getDb().execute(sql`truncate "user", verification, rate_limits cascade`);
    current = await createAccount("dueno@ejemplo.mx", opts);
  });

  afterEach(() => {
    if (prevKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prevKey;
  });

  afterAll(async () => {
    current = null;
    setDb(null);
    await (client instanceof Pool ? client.end() : client?.close());
  });
}

/** No Anthropic key in each test (demo mode), for what does not use the database. */
export function noKey(): void {
  beforeEach(() => vi.stubEnv("ANTHROPIC_API_KEY", undefined));
  afterEach(() => void vi.unstubAllEnvs());
}

/** Request to the API with the current account's session; `cookie: ""` makes it without a session. */
export function request(
  route: string,
  { method = "GET", body, headers, cookie = account().cookie }: { method?: string; body?: BodyInit; headers?: HeadersInit; cookie?: string } = {}
): NextRequest {
  const h = new Headers(headers);
  if (cookie) h.set("cookie", cookie);
  return new NextRequest(`${BASE}${route}`, { method, body, headers: h });
}

export const ctxId = (id: string) => ({ params: Promise.resolve({ id }) });

const FOLIO = "COT-2026-0900";

/** Saves the quote in the current account. If it carries its own folio, it keeps it. */
export async function save(quote: Quote, businessId = account().businessId): Promise<Quote> {
  const saved = await insertQuote(businessId, quote);
  if (quote.folio === FOLIO) return saved;
  await getDb().update(schema.quotes).set({ folio: quote.folio }).where(eq(schema.quotes.id, quote.id));
  return { ...saved, folio: quote.folio };
}

/** Reads a quote from the current account. */
export const readStored = (id: string) => getQuote(account().businessId, id);

/** The client taps "Acepto" on their link: sends the version they have on screen (the current one, unless another is given). */
export async function acceptAsClient(id: string, { cookie = "", version }: { cookie?: string; version?: string } = {}) {
  const r = await getPublicQuote(id);
  const body = JSON.stringify({ version: version ?? (r ? clientVersion(r.quote) : "") });
  return aceptarRoute.POST(
    request(`/api/pagar/${id}/aceptar`, { method: "POST", body, headers: { "content-type": "application/json" }, cookie }),
    ctxId(id)
  );
}

export function makeQuote(over: Record<string, unknown> = {}) {
  return {
    id: "q-test-1",
    folio: FOLIO,
    createdAt: new Date().toISOString(),
    status: "draft",
    client: { name: "Cliente Prueba", phone: "5213312345678", address: "Calle 1" },
    job: { trade: "pintura", description: "Pintura interior", areaM2: 40, notes: "", timing: "Pronto" },
    items: [{ description: "Pintura vinílica interior (2 manos)", quantity: 40, unit: "m²", unitPrice: 95, total: 3800 }],
    subtotal: 3800,
    iva: 608,
    total: 4408,
    extrasTotal: 0,
    deposit: 2204,
    depositRule: { type: "percent", value: 50 },
    transcript: "",
    message: "Hola",
    steps: [],
    followUpAt: new Date().toISOString(),
    photos: 0,
    origin: "agent",
    ...over,
  } as Quote;
}

/** A small File for forms. */
export function file(name: string, type: string, bytes: number | string = 8): File {
  const content = typeof bytes === "number" ? new Uint8Array(bytes).fill(1) : bytes;
  return new File([content], name, { type });
}
