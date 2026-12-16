import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as catalogoRoute from "@/app/api/catalogo/route";
import * as conceptoRoute from "@/app/api/catalogo/[id]/route";
import * as importarRoute from "@/app/api/catalogo/importar/route";
import * as negocioRoute from "@/app/api/negocio/route";
import { CATALOG } from "@/lib/catalog";
import { listCatalog } from "@/lib/catalog-store";
import { negocioPorId } from "@/lib/business-store";
import { crearCuenta, ctxId, cuenta, pedir, setupDb } from "./helpers";

setupDb();

const json = (url: string, method: string, body?: unknown, cookie?: string) =>
  pedir(url, {
    cookie,
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

const nuevo = { concepto: "Instalación de minisplit 1 ton", categoria: "Climas", unidad: "servicio", precio: "2,800", costo: "1900" };

const negocio = {
  nombre: "Climas del Bajío",
  responsable: "",
  telefono: "477 123 4567",
  ciudad: "León, Guanajuato",
  giro: "Climas",
  condicionesPago: "50% de anticipo.",
  garantia: "6 meses.",
  vigenciaDias: 20,
  anticipoPct: 50,
};

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("/api/catalogo", () => {
  it("GET lista los precios del negocio y el máximo", async () => {
    const body = await (await catalogoRoute.GET(json("/api/catalogo", "GET"))).json();
    expect(body.maximo).toBe(300);
    expect(body.conceptos).toHaveLength(CATALOG.length);
  });

  it("POST valida, crea (201) y no repite", async () => {
    const res = await catalogoRoute.POST(json("/api/catalogo", "POST", nuevo));
    expect(res.status).toBe(201);
    const { concepto } = await res.json();
    expect(concepto).toMatchObject({ categoria: "Climas", precio: 2800, costo: 1900 });

    const malo = await catalogoRoute.POST(json("/api/catalogo", "POST", { ...nuevo, unidad: "galaxia" }));
    expect(malo.status).toBe(400);
    expect((await malo.json()).error).toMatch(/Unidad no reconocida/);
    expect((await catalogoRoute.POST(json("/api/catalogo", "POST", "{no json"))).status).toBe(400);
    expect((await catalogoRoute.POST(json("/api/catalogo", "POST", nuevo))).status).toBe(409);
  });

  it("rechaza cuerpos de más de 4 KB", async () => {
    const res = await catalogoRoute.POST(json("/api/catalogo", "POST", { ...nuevo, extra: "x".repeat(5000) }));
    expect(res.status).toBe(413);
  });
});

describe("/api/catalogo/[id]", () => {
  it("PATCH edita y DELETE borra un concepto propio", async () => {
    const { concepto } = await (await catalogoRoute.POST(json("/api/catalogo", "POST", nuevo))).json();
    const res = await conceptoRoute.PATCH(json(`/api/catalogo/${concepto.id}`, "PATCH", { ...nuevo, precio: 3100 }), ctxId(concepto.id));
    expect(res.status).toBe(200);
    expect((await res.json()).concepto).toMatchObject({ id: concepto.id, precio: 3100 });

    const del = await conceptoRoute.DELETE(json(`/api/catalogo/${concepto.id}`, "DELETE"), ctxId(concepto.id));
    expect(del.status).toBe(200);
    expect((await conceptoRoute.DELETE(json(`/api/catalogo/${concepto.id}`, "DELETE"), ctxId(concepto.id))).status).toBe(404);
    expect((await conceptoRoute.PATCH(json("/api/catalogo/x", "PATCH", nuevo), ctxId("no-existe"))).status).toBe(404);
    expect((await conceptoRoute.PATCH(json("/api/catalogo/x", "PATCH", nuevo), ctxId("../../etc"))).status).toBe(400);
  });
});

describe("/api/catalogo/importar", () => {
  it("carga las filas válidas y reporta las omitidas", async () => {
    const texto = [
      "concepto\tunidad\tprecio\tcategoría\tcosto",
      "Instalación de minisplit 1 ton\tservicio\t2800\tClimas\t1900",
      "Carga de gas R410\tkg\t450\tClimas",
      "Sin precio\tservicio",
      `${CATALOG[0].concepto}\t${CATALOG[0].unidad}\t1\t${CATALOG[0].categoria}`,
    ].join("\n");
    const res = await importarRoute.POST(json("/api/catalogo/importar", "POST", { texto }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.agregados.map((p: { concepto: string }) => p.concepto)).toEqual(["Instalación de minisplit 1 ton", "Carga de gas R410"]);
    expect(body.omitidos).toEqual([
      { concepto: "Fila 4", motivo: "Falta el precio." },
      { concepto: "Fila 5", motivo: expect.stringMatching(/Ya está en tu lista/) },
    ]);
    expect(await listCatalog(cuenta().negocioId)).toHaveLength(CATALOG.length + 2);
  });

  it("sin filas válidas o sin texto responde 400; texto demasiado largo, 413", async () => {
    expect((await importarRoute.POST(json("/api/catalogo/importar", "POST", { texto: "" }))).status).toBe(400);
    expect((await importarRoute.POST(json("/api/catalogo/importar", "POST", { texto: "nada útil aquí" }))).status).toBe(400);
    expect((await importarRoute.POST(json("/api/catalogo/importar", "POST", { texto: "a\tpieza\t1\n".repeat(7000) }))).status).toBe(413);
  });
});

describe("/api/negocio", () => {
  it("PUT guarda los datos y conserva los precios", async () => {
    const res = await negocioRoute.PUT(json("/api/negocio", "PUT", negocio));
    expect(res.status).toBe(200);
    expect(await negocioPorId(cuenta().negocioId)).toMatchObject({ nombre: "Climas del Bajío", vigenciaDias: 20, giro: "Climas" });
    expect(await listCatalog(cuenta().negocioId)).toHaveLength(CATALOG.length);

    const malo = await negocioRoute.PUT(json("/api/negocio", "PUT", { ...negocio, telefono: "12" }));
    expect(malo.status).toBe(400);
  });
});

describe("sin sesión o con otra cuenta", () => {
  const id = CATALOG[0].id;
  const todas = (cookie: string) =>
    Promise.all([
      catalogoRoute.GET(json("/api/catalogo", "GET", undefined, cookie)),
      catalogoRoute.POST(json("/api/catalogo", "POST", nuevo, cookie)),
      conceptoRoute.PATCH(json(`/api/catalogo/${id}`, "PATCH", nuevo, cookie), ctxId(id)),
      conceptoRoute.DELETE(json(`/api/catalogo/${id}`, "DELETE", undefined, cookie), ctxId(id)),
      importarRoute.POST(json("/api/catalogo/importar", "POST", { texto: "Resane\tm²\t40" }, cookie)),
      negocioRoute.PUT(json("/api/negocio", "PUT", negocio, cookie)),
    ]);

  it("sin sesión todo responde 401 y nada cambia", async () => {
    expect((await todas("")).map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401]);
    expect(await listCatalog(cuenta().negocioId)).toEqual(CATALOG);
  });

  it("los precios y datos de otro negocio no cambian", async () => {
    const { cookie } = await crearCuenta("vecino@ejemplo.mx", { precios: false });
    await todas(cookie);
    expect(await listCatalog(cuenta().negocioId)).toEqual(CATALOG);
    expect((await negocioPorId(cuenta().negocioId))?.nombre).not.toBe(negocio.nombre);
  });
});
