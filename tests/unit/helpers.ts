import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { getAuth } from "@/lib/auth";
import type { BusinessProfile } from "@/lib/business";
import { saveBusiness, terminarBienvenida } from "@/lib/business-store";
import { CATALOG } from "@/lib/catalog";
import { getDb, setDb, type Db } from "@/lib/db/cliente";
import * as esquema from "@/lib/db/esquema";
import { getQuote, getQuotePublica, insertQuote, versionCliente } from "@/lib/quote-store";
import * as aceptarRoute from "@/app/api/pagar/[id]/aceptar/route";
import type { Quote } from "@/lib/types";

export const BASE = "http://localhost:3000";

export const NEGOCIO: BusinessProfile = {
  nombre: "Impermeabilizaciones Valenzuela",
  responsable: "Sebastián Valenzuela",
  telefono: "33 3615 2048",
  ciudad: "Guadalajara, Jalisco",
  giro: "",
  rfc: "",
  correo: "",
  vigenciaDias: 15,
  anticipoPct: 50,
  condicionesPago: "Anticipo del 50% para arrancar; el 50% restante al terminar.",
  garantia: "12 meses en mano de obra.",
  banco: "",
  clabe: "",
  titular: "",
};

/** Lo que el agente necesita del negocio: su perfil y el catálogo de ejemplo. */
export const CONTEXTO = { negocio: NEGOCIO, catalog: CATALOG };

export type Cuenta = { userId: string; negocioId: string; correo: string; cookie: string };

/** Entra con un código, como en la app: la primera vez crea la cuenta. Devuelve la cookie. */
export async function entrar(correo: string): Promise<{ userId: string; cookie: string }> {
  const auth = getAuth();
  const otp = await auth.api.createVerificationOTP({ body: { email: correo, type: "sign-in" } });
  const { headers, response } = await auth.api.signInEmailOTP({ body: { email: correo, otp }, returnHeaders: true });
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { userId: response.user.id, cookie };
}

/** Cuenta con su negocio y los 15 conceptos de ejemplo, con los ids de `CATALOG`. */
export async function crearCuenta(correo: string, { precios = true } = {}): Promise<Cuenta> {
  const { userId, cookie } = await entrar(correo);
  const negocio = await saveBusiness(userId, NEGOCIO);
  await terminarBienvenida(negocio.id);
  if (precios) await getDb().insert(esquema.conceptos).values(CATALOG.map((p) => ({ ...p, negocioId: negocio.id })));
  return { userId, negocioId: negocio.id, correo, cookie };
}

/** La cuenta con la que trabaja la prueba en curso. */
let actual: Cuenta | null = null;
export function cuenta(): Cuenta {
  if (!actual) throw new Error("Falta setupDb() en esta prueba");
  return actual;
}

/**
 * Postgres en memoria (PGlite) con las migraciones reales, y sin llave de Anthropic (modo demo).
 * Cada prueba empieza con una sola cuenta, sin cotizaciones.
 */
export function setupDb(opts: { precios?: boolean } = {}): void {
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
    actual = await crearCuenta("dueno@ejemplo.mx", opts);
  });

  afterEach(() => {
    if (prevKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prevKey;
  });

  afterAll(async () => {
    actual = null;
    setDb(null);
    await client?.close();
  });
}

/** Sin llave de Anthropic en cada prueba (modo demo), para lo que no usa la base. */
export function sinLlave(): void {
  beforeEach(() => vi.stubEnv("ANTHROPIC_API_KEY", undefined));
  afterEach(() => void vi.unstubAllEnvs());
}

/** Petición a la API con la sesión de la cuenta actual; `cookie: ""` la hace sin sesión. */
export function pedir(
  ruta: string,
  { method = "GET", body, headers, cookie = cuenta().cookie }: { method?: string; body?: BodyInit; headers?: HeadersInit; cookie?: string } = {}
): NextRequest {
  const h = new Headers(headers);
  if (cookie) h.set("cookie", cookie);
  return new NextRequest(`${BASE}${ruta}`, { method, body, headers: h });
}

export const ctxId = (id: string) => ({ params: Promise.resolve({ id }) });

const FOLIO = "COT-2026-0900";

/** Guarda la cotización en la cuenta actual. Si trae un folio propio, lo conserva. */
export async function guardar(quote: Quote, negocioId = cuenta().negocioId): Promise<Quote> {
  const guardada = await insertQuote(negocioId, quote);
  if (quote.folio === FOLIO) return guardada;
  await getDb().update(esquema.cotizaciones).set({ folio: quote.folio }).where(eq(esquema.cotizaciones.id, quote.id));
  return { ...guardada, folio: quote.folio };
}

/** Lee una cotización de la cuenta actual. */
export const leer = (id: string) => getQuote(cuenta().negocioId, id);

/** El cliente toca "Acepto" en su link: manda la versión que tiene en pantalla (la actual, salvo que se dé otra). */
export async function aceptarComoCliente(id: string, { cookie = "", version }: { cookie?: string; version?: string } = {}) {
  const r = await getQuotePublica(id);
  const body = JSON.stringify({ version: version ?? (r ? versionCliente(r.quote) : "") });
  return aceptarRoute.POST(
    pedir(`/api/pagar/${id}/aceptar`, { method: "POST", body, headers: { "content-type": "application/json" }, cookie }),
    ctxId(id)
  );
}

export function makeQuote(over: Record<string, unknown> = {}) {
  return {
    id: "q-test-1",
    folio: FOLIO,
    createdAt: new Date().toISOString(),
    status: "borrador",
    cliente: { nombre: "Cliente Prueba", telefono: "5213312345678", direccion: "Calle 1" },
    trabajo: { oficio: "pintura", descripcion: "Pintura interior", areaM2: 40, notas: "", cuando: "Pronto" },
    items: [{ descripcion: "Pintura vinílica interior (2 manos)", cantidad: 40, unidad: "m²", precioUnitario: 95, total: 3800 }],
    subtotal: 3800,
    iva: 608,
    total: 4408,
    anticipo: 2204,
    anticipoRegla: { tipo: "porcentaje", valor: 50 },
    transcripcion: "",
    mensaje: "Hola",
    steps: [],
    followUpAt: new Date().toISOString(),
    fotos: 0,
    origen: "agente",
    ...over,
  } as Quote;
}

/** Un File pequeño para formularios. */
export function file(name: string, type: string, bytes: number | string = 8): File {
  const content = typeof bytes === "number" ? new Uint8Array(bytes).fill(1) : bytes;
  return new File([content], name, { type });
}
