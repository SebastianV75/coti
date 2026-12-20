import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { getAuth } from "@/lib/auth";
import type { BusinessProfile } from "@/lib/business";
import { saveBusiness, finishOnboarding } from "@/lib/business-store";
import { CATALOG } from "@/lib/catalog";
import { getDb, setDb, type Db } from "@/lib/db/cliente";
import * as esquema from "@/lib/db/esquema";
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

/** Lo que el agente necesita del negocio: su perfil y el catálogo de ejemplo. */
export const CONTEXT = { business: BUSINESS, catalog: CATALOG };

export type Account = { userId: string; businessId: string; email: string; cookie: string };

/** Entra con un código, como en la app: la primera vez crea la cuenta. Devuelve la cookie. */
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

/** Cuenta con su negocio y los 15 conceptos de ejemplo, con los ids de `CATALOG`. */
export async function createAccount(email: string, { prices = true } = {}): Promise<Account> {
  const { userId, cookie } = await signIn(email);
  const business = await saveBusiness(userId, BUSINESS);
  await finishOnboarding(business.id);
  if (prices) await getDb().insert(esquema.concepts).values(CATALOG.map((p) => ({ ...p, businessId: business.id })));
  return { userId, businessId: business.id, email, cookie };
}

/** La cuenta con la que trabaja la prueba en curso. */
let current: Account | null = null;
export function account(): Account {
  if (!current) throw new Error("Falta setupDb() en esta prueba");
  return current;
}

/**
 * Postgres en memoria (PGlite) con las migraciones reales, y sin llave de Anthropic (modo demo).
 * Cada prueba empieza con una sola cuenta, sin cotizaciones.
 */
export function setupDb(opts: { prices?: boolean } = {}): void {
  let client: PGlite;
  const prevKey = process.env.ANTHROPIC_API_KEY;

  beforeAll(async () => {
    client = new PGlite();
    const db = drizzle(client, { schema: esquema });
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    setDb(db as unknown as Db);
  }, 60_000);

  beforeEach(async () => {
    delete process.env.ANTHROPIC_API_KEY;
    await getDb().execute(sql`truncate "user", verification cascade`);
    current = await createAccount("dueno@ejemplo.mx", opts);
  });

  afterEach(() => {
    if (prevKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prevKey;
  });

  afterAll(async () => {
    current = null;
    setDb(null);
    await client?.close();
  });
}

/** Sin llave de Anthropic en cada prueba (modo demo), para lo que no usa la base. */
export function noKey(): void {
  beforeEach(() => vi.stubEnv("ANTHROPIC_API_KEY", undefined));
  afterEach(() => void vi.unstubAllEnvs());
}

/** Petición a la API con la sesión de la cuenta actual; `cookie: ""` la hace sin sesión. */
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

/** Guarda la cotización en la cuenta actual. Si trae un folio propio, lo conserva. */
export async function save(quote: Quote, businessId = account().businessId): Promise<Quote> {
  const savedOne = await insertQuote(businessId, quote);
  if (quote.folio === FOLIO) return savedOne;
  await getDb().update(esquema.quotes).set({ folio: quote.folio }).where(eq(esquema.quotes.id, quote.id));
  return { ...savedOne, folio: quote.folio };
}

/** Lee una cotización de la cuenta actual. */
export const readIt = (id: string) => getQuote(account().businessId, id);

/** El cliente toca "Acepto" en su link: manda la versión que tiene en pantalla (la actual, salvo que se dé otra). */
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

/** Un File pequeño para formularios. */
export function file(name: string, type: string, bytes: number | string = 8): File {
  const content = typeof bytes === "number" ? new Uint8Array(bytes).fill(1) : bytes;
  return new File([content], name, { type });
}
