import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as catalogoRoute from "@/app/api/catalogo/route";
import * as conceptoRoute from "@/app/api/catalogo/[id]/route";
import * as importarRoute from "@/app/api/catalogo/importar/route";
import * as duenoRoute from "@/app/api/dueno/route";
import * as negocioRoute from "@/app/api/negocio/route";
import { CATALOG } from "@/lib/catalog";
import { conProteccion } from "@/lib/catalog-api";
import { addConcept, listCatalog } from "@/lib/catalog-store";
import {
  COOKIE_DUENO,
  DURACION_SESION_MS,
  claveCorrecta,
  claveDueno,
  firmarSesion,
  permisosDe,
  verificarSesion,
} from "@/lib/security/dueno";
import { classify } from "@/lib/security/request-policy";
import { securityConfig } from "@/lib/security/config";
import { setupTempData } from "./helpers";

setupTempData();

const CLAVE = "clave-del-dueno-de-prueba-123";
const BASE = "http://localhost:3000";
const ctxId = (id: string) => ({ params: Promise.resolve({ id }) });

function req(url: string, method: string, body?: unknown, cookie?: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (cookie) headers.cookie = `${COOKIE_DUENO}=${cookie}`;
  return new NextRequest(`${BASE}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const nuevo = { concepto: "Instalación de minisplit 1 ton", categoria: "Climas", unidad: "servicio", precio: 2800, costo: 1900 };
const negocio = {
  nombre: "Climas del Bajío",
  responsable: "",
  telefono: "477 123 4567",
  ciudad: "León, Guanajuato",
  giro: "Climas",
  condicionesPago: "50% de anticipo.",
  garantia: "6 meses.",
  vigenciaDias: 20,
};
/** Concepto con costo para revisar qué sale y qué no. */
const conCosto = { ...CATALOG[0], costo: 123.45 };

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("cookie de dueño", () => {
  const ahora = Date.UTC(2026, 11, 11, 12);

  it("una sesión firmada con la clave es válida y no contiene la clave", () => {
    const token = firmarSesion(CLAVE, ahora);
    expect(token).not.toContain(CLAVE);
    expect(token).toMatch(/^v1\.\d+\.[A-Za-z0-9_-]+$/);
    expect(verificarSesion(token, CLAVE, ahora)).toBe(true);
    expect(verificarSesion(token, CLAVE, ahora + DURACION_SESION_MS - 1)).toBe(true);
  });

  it("una cookie alterada no vale", () => {
    const token = firmarSesion(CLAVE, ahora);
    const [v, emitida, firma] = token.split(".");
    const otraLetra = firma[0] === "A" ? "B" : "A";
    expect(verificarSesion(`${v}.${emitida}.${otraLetra}${firma.slice(1)}`, CLAVE, ahora)).toBe(false);
    // Cambiar la fecha para alargar la sesión invalida la firma.
    expect(verificarSesion(`${v}.${Number(emitida) + 1000}.${firma}`, CLAVE, ahora)).toBe(false);
    expect(verificarSesion(`v2.${emitida}.${firma}`, CLAVE, ahora)).toBe(false);
    expect(verificarSesion(`${token}.extra`, CLAVE, ahora)).toBe(false);
    expect(verificarSesion("basura", CLAVE, ahora)).toBe(false);
    expect(verificarSesion("", CLAVE, ahora)).toBe(false);
    expect(verificarSesion(undefined, CLAVE, ahora)).toBe(false);
  });

  it("firmada con otra clave no vale (cambiar la clave cierra todas las sesiones)", () => {
    expect(verificarSesion(firmarSesion("otra-clave", ahora), CLAVE, ahora)).toBe(false);
  });

  it("vencida o emitida en el futuro no vale", () => {
    const token = firmarSesion(CLAVE, ahora);
    expect(verificarSesion(token, CLAVE, ahora + DURACION_SESION_MS + 1)).toBe(false);
    expect(verificarSesion(firmarSesion(CLAVE, ahora + 60 * 60_000), CLAVE, ahora)).toBe(false);
  });

  it("sin clave configurada nada vale y el modo dueño está apagado", () => {
    expect(claveDueno({})).toBeNull();
    expect(claveDueno({ COTI_CLAVE_DUENO: "   " })).toBeNull();
    expect(verificarSesion(firmarSesion(CLAVE, ahora), null, ahora)).toBe(false);
    expect(claveCorrecta(CLAVE, null)).toBe(false);
  });

  it("compara la clave escrita (ignora espacios alrededor)", () => {
    expect(claveCorrecta(CLAVE, CLAVE)).toBe(true);
    expect(claveCorrecta(`  ${CLAVE}\n`, CLAVE)).toBe(true);
    expect(claveCorrecta(CLAVE.slice(0, -1), CLAVE)).toBe(false);
    expect(claveCorrecta("", CLAVE)).toBe(false);
    expect(claveCorrecta(123, CLAVE)).toBe(false);
    expect(claveCorrecta("x".repeat(600), CLAVE)).toBe(false);
  });
});

describe("permisos", () => {
  it("sin clave se conserva el comportamiento de siempre (manda COTI_PROTECT_SEEDS)", () => {
    expect(permisosDe(undefined, { COTI_PROTECT_SEEDS: "false" })).toEqual({
      modo: "sin-clave",
      verCostos: true,
      editarEjemplos: true,
      editarNegocio: true,
    });
    expect(permisosDe(undefined, {})).toEqual({
      modo: "sin-clave",
      verCostos: true,
      editarEjemplos: false,
      editarNegocio: false,
    });
  });

  it("con clave: el dueño puede todo y el visitante nada de lo privado, aunque COTI_PROTECT_SEEDS=false", () => {
    const env = { COTI_CLAVE_DUENO: CLAVE, COTI_PROTECT_SEEDS: "false" };
    expect(permisosDe(firmarSesion(CLAVE), env)).toEqual({
      modo: "dueno",
      verCostos: true,
      editarEjemplos: true,
      editarNegocio: true,
    });
    expect(permisosDe(undefined, env)).toEqual({
      modo: "visitante",
      verCostos: false,
      editarEjemplos: false,
      editarNegocio: false,
    });
    expect(permisosDe(firmarSesion("otra"), env).modo).toBe("visitante");
  });

  it("conProteccion quita el costo a quien no lo puede ver", () => {
    const dueno = permisosDe(undefined, { COTI_PROTECT_SEEDS: "false" });
    const visitante = permisosDe(undefined, { COTI_CLAVE_DUENO: CLAVE });
    expect(conProteccion([conCosto], dueno)[0].costo).toBe(123.45);
    expect(conProteccion([conCosto], visitante)[0]).not.toHaveProperty("costo");
  });

  it("los intentos de clave tienen su propio límite de tasa", () => {
    expect(classify("POST", "/api/dueno")).toBe("owner");
    expect(classify("DELETE", "/api/dueno")).toBe("write");
    expect(securityConfig({}).rate.owner).toEqual({ limit: 10, windowMs: 600_000 });
  });
});

describe("/api/dueno", () => {
  it("sin clave configurada no se puede entrar (404)", async () => {
    const res = await duenoRoute.POST(req("/api/dueno", "POST", { clave: CLAVE }));
    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await (await duenoRoute.GET(req("/api/dueno", "GET"))).json()).toEqual({ modo: "sin-clave" });
  });

  it("con la clave mala responde 401 y no da cookie", async () => {
    vi.stubEnv("COTI_CLAVE_DUENO", CLAVE);
    const res = await duenoRoute.POST(req("/api/dueno", "POST", { clave: "no-es" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await duenoRoute.POST(req("/api/dueno", "POST", {}))).status).toBe(401);
  });

  it("con la clave buena deja una cookie httpOnly, SameSite=Lax y firmada", async () => {
    vi.stubEnv("COTI_CLAVE_DUENO", CLAVE);
    const res = await duenoRoute.POST(req("/api/dueno", "POST", { clave: CLAVE }));
    expect(res.status).toBe(200);
    const cookie = res.cookies.get(COOKIE_DUENO);
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("lax");
    expect(cookie?.value).not.toContain(CLAVE);
    expect(verificarSesion(cookie?.value, CLAVE)).toBe(true);
    expect(await (await duenoRoute.GET(req("/api/dueno", "GET", undefined, cookie?.value))).json()).toEqual({ modo: "dueno" });
  });

  it("en producción la cookie es Secure", async () => {
    vi.stubEnv("COTI_CLAVE_DUENO", CLAVE);
    vi.stubEnv("NODE_ENV", "production");
    const res = await duenoRoute.POST(req("/api/dueno", "POST", { clave: CLAVE }));
    expect(res.cookies.get(COOKIE_DUENO)?.secure).toBe(true);
  });

  it("DELETE borra la cookie (salir del modo dueño)", async () => {
    vi.stubEnv("COTI_CLAVE_DUENO", CLAVE);
    const res = await duenoRoute.DELETE();
    expect(res.cookies.get(COOKIE_DUENO)?.value).toBe("");
    expect(res.headers.get("set-cookie")).toMatch(/Max-Age=0/i);
  });
});

describe("Mis precios con modo dueño", () => {
  beforeEach(() => vi.stubEnv("COTI_CLAVE_DUENO", CLAVE));
  const dueno = () => firmarSesion(CLAVE);

  it("GET /api/catalogo no manda costos sin la cookie de dueño", async () => {
    const propio = await addConcept({ ...nuevo, unidad: "servicio" });
    const visitante = await (await catalogoRoute.GET(req("/api/catalogo", "GET"))).json();
    expect(visitante.conceptos).toHaveLength(CATALOG.length + 1);
    expect(visitante.conceptos.some((c: object) => "costo" in c)).toBe(false);
    expect(JSON.stringify(visitante)).not.toMatch(/costo/);

    const conCookieFalsa = await (await catalogoRoute.GET(req("/api/catalogo", "GET", undefined, firmarSesion("otra")))).json();
    expect(conCookieFalsa.conceptos.some((c: object) => "costo" in c)).toBe(false);

    const delDueno = await (await catalogoRoute.GET(req("/api/catalogo", "GET", undefined, dueno()))).json();
    expect(delDueno.conceptos.find((c: { id: string }) => c.id === propio.id).costo).toBe(1900);
    expect(delDueno.conceptos.every((c: { protegido: boolean }) => !c.protegido)).toBe(true);
  });

  it("sin clave configurada GET /api/catalogo sigue mandando costos (comportamiento de siempre)", async () => {
    vi.stubEnv("COTI_CLAVE_DUENO", "");
    const propio = await addConcept({ ...nuevo, unidad: "servicio" });
    const body = await (await catalogoRoute.GET(req("/api/catalogo", "GET"))).json();
    expect(body.conceptos.find((c: { id: string }) => c.id === propio.id).costo).toBe(1900);
  });

  it("el visitante agrega, edita y borra lo suyo, sin ver el costo, y no toca los de ejemplo", async () => {
    const creado = await catalogoRoute.POST(req("/api/catalogo", "POST", nuevo));
    expect(creado.status).toBe(201);
    const { concepto } = await creado.json();
    expect(concepto).not.toHaveProperty("costo");
    expect(concepto.protegido).toBe(false);

    // Edita sin mandar costo (no lo ve): se conserva el que ya tenía.
    const sinCosto = { concepto: nuevo.concepto, categoria: nuevo.categoria, unidad: nuevo.unidad, precio: nuevo.precio };
    const editado = await conceptoRoute.PATCH(req(`/api/catalogo/${concepto.id}`, "PATCH", { ...sinCosto, precio: 3100 }), ctxId(concepto.id));
    expect(editado.status).toBe(200);
    expect((await editado.json()).concepto).not.toHaveProperty("costo");
    expect((await listCatalog()).find((p) => p.id === concepto.id)).toMatchObject({ precio: 3100, costo: 1900 });

    expect((await conceptoRoute.DELETE(req(`/api/catalogo/${concepto.id}`, "DELETE"), ctxId(concepto.id))).status).toBe(200);

    const seed = CATALOG[0];
    expect((await conceptoRoute.DELETE(req(`/api/catalogo/${seed.id}`, "DELETE"), ctxId(seed.id))).status).toBe(403);
    expect((await conceptoRoute.PATCH(req(`/api/catalogo/${seed.id}`, "PATCH", nuevo), ctxId(seed.id))).status).toBe(403);
    expect(await listCatalog()).toEqual(CATALOG);
  });

  it("la importación del visitante tampoco devuelve costos", async () => {
    const texto = "concepto\tunidad\tprecio\tcategoría\tcosto\nCarga de gas R410\tkg\t450\tClimas\t280";
    const body = await (await importarRoute.POST(req("/api/catalogo/importar", "POST", { texto }))).json();
    expect(body.agregados).toHaveLength(1);
    expect(body.agregados[0]).not.toHaveProperty("costo");
  });

  it("el dueño edita y borra los conceptos de ejemplo", async () => {
    const seed = CATALOG[0];
    const patch = await conceptoRoute.PATCH(
      req(`/api/catalogo/${seed.id}`, "PATCH", { concepto: seed.concepto, categoria: seed.categoria, unidad: seed.unidad, precio: 999, costo: 500 }, dueno()),
      ctxId(seed.id)
    );
    expect(patch.status).toBe(200);
    expect((await patch.json()).concepto).toMatchObject({ precio: 999, costo: 500, protegido: false });
    // El dueño sí puede quitar el costo: lo que manda es lo que queda.
    const sinCosto = await conceptoRoute.PATCH(
      req(`/api/catalogo/${seed.id}`, "PATCH", { concepto: seed.concepto, categoria: seed.categoria, unidad: seed.unidad, precio: 999 }, dueno()),
      ctxId(seed.id)
    );
    expect((await sinCosto.json()).concepto).not.toHaveProperty("costo");
    expect((await conceptoRoute.DELETE(req(`/api/catalogo/${seed.id}`, "DELETE", undefined, dueno()), ctxId(seed.id))).status).toBe(200);
    expect((await listCatalog()).some((p) => p.id === seed.id)).toBe(false);
  });

  it("/api/negocio: solo lectura para el visitante, editable para el dueño", async () => {
    const visitante = await negocioRoute.PUT(req("/api/negocio", "PUT", negocio));
    expect(visitante.status).toBe(403);
    expect((await (await negocioRoute.GET(req("/api/negocio", "GET"))).json()).bloqueado).toBe(true);

    const res = await negocioRoute.PUT(req("/api/negocio", "PUT", negocio, dueno()));
    expect(res.status).toBe(200);
    const body = await (await negocioRoute.GET(req("/api/negocio", "GET", undefined, dueno()))).json();
    expect(body.bloqueado).toBe(false);
    expect(body.negocio.nombre).toBe("Climas del Bajío");
  });
});
