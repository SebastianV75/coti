import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as catalogoRoute from "@/app/api/catalogo/route";
import * as conceptoRoute from "@/app/api/catalogo/[id]/route";
import * as importarRoute from "@/app/api/catalogo/importar/route";
import * as negocioRoute from "@/app/api/negocio/route";
import { CATALOG } from "@/lib/catalog";
import { listCatalog } from "@/lib/catalog-store";
import { businessById } from "@/lib/business-store";
import { createAccount, ctxId, account, request, setupDb } from "./helpers";

setupDb();

const json = (url: string, method: string, body?: unknown, cookie?: string) =>
  request(url, {
    cookie,
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

const newValue = { concept: "Instalación de minisplit 1 ton", category: "Climas", unit: "servicio", price: "2,800", cost: "1900" };

const business = {
  name: "Climas del Bajío",
  contactName: "",
  phone: "477 123 4567",
  city: "León, Guanajuato",
  industry: "Climas",
  paymentTerms: "50% de anticipo.",
  warranty: "6 meses.",
  validityDays: 20,
  depositPct: 50,
};

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("/api/catalogo", () => {
  it("GET lists the business prices and the maximum", async () => {
    const body = await (await catalogoRoute.GET(json("/api/catalogo", "GET"))).json();
    expect(body.maximum).toBe(300);
    expect(body.concepts).toHaveLength(CATALOG.length);
  });

  it("POST validates, creates (201) and does not repeat", async () => {
    const res = await catalogoRoute.POST(json("/api/catalogo", "POST", newValue));
    expect(res.status).toBe(201);
    const { concept } = await res.json();
    expect(concept).toMatchObject({ category: "Climas", price: 2800, cost: 1900 });

    const badValue = await catalogoRoute.POST(json("/api/catalogo", "POST", { ...newValue, unit: "galaxia" }));
    expect(badValue.status).toBe(400);
    expect((await badValue.json()).error).toMatch(/Unidad no reconocida/);
    expect((await catalogoRoute.POST(json("/api/catalogo", "POST", "{no json"))).status).toBe(400);
    expect((await catalogoRoute.POST(json("/api/catalogo", "POST", newValue))).status).toBe(409);
  });

  it("rejects bodies over 4 KB", async () => {
    const res = await catalogoRoute.POST(json("/api/catalogo", "POST", { ...newValue, extra: "x".repeat(5000) }));
    expect(res.status).toBe(413);
  });
});

describe("/api/catalogo/[id]", () => {
  it("PATCH edits and DELETE removes a custom concept", async () => {
    const { concept } = await (await catalogoRoute.POST(json("/api/catalogo", "POST", newValue))).json();
    const res = await conceptoRoute.PATCH(json(`/api/catalogo/${concept.id}`, "PATCH", { ...newValue, price: 3100 }), ctxId(concept.id));
    expect(res.status).toBe(200);
    expect((await res.json()).concept).toMatchObject({ id: concept.id, price: 3100 });

    const ofThe = await conceptoRoute.DELETE(json(`/api/catalogo/${concept.id}`, "DELETE"), ctxId(concept.id));
    expect(ofThe.status).toBe(200);
    expect((await conceptoRoute.DELETE(json(`/api/catalogo/${concept.id}`, "DELETE"), ctxId(concept.id))).status).toBe(404);
    expect((await conceptoRoute.PATCH(json("/api/catalogo/x", "PATCH", newValue), ctxId("no-existe"))).status).toBe(404);
    expect((await conceptoRoute.PATCH(json("/api/catalogo/x", "PATCH", newValue), ctxId("../../etc"))).status).toBe(400);
  });
});

describe("/api/catalogo/importar", () => {
  it("loads the valid rows and reports the skipped ones", async () => {
    const text = [
      "concepto\tunidad\tprecio\tcategoría\tcosto",
      "Instalación de minisplit 1 ton\tservicio\t2800\tClimas\t1900",
      "Carga de gas R410\tkg\t450\tClimas",
      "Sin precio\tservicio",
      `${CATALOG[0].concept}\t${CATALOG[0].unit}\t1\t${CATALOG[0].category}`,
    ].join("\n");
    const res = await importarRoute.POST(json("/api/catalogo/importar", "POST", { text }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added.map((p: { concept: string }) => p.concept)).toEqual(["Instalación de minisplit 1 ton", "Carga de gas R410"]);
    expect(body.skipped).toEqual([
      { concept: "Fila 4", reason: "Falta el precio." },
      { concept: "Fila 5", reason: expect.stringMatching(/Ya está en tu lista/) },
    ]);
    expect(await listCatalog(account().businessId)).toHaveLength(CATALOG.length + 2);
  });

  it("without valid rows or without text it answers 400; text too long, 413", async () => {
    expect((await importarRoute.POST(json("/api/catalogo/importar", "POST", { text: "" }))).status).toBe(400);
    expect((await importarRoute.POST(json("/api/catalogo/importar", "POST", { text: "nada útil aquí" }))).status).toBe(400);
    expect((await importarRoute.POST(json("/api/catalogo/importar", "POST", { text: "a\tpieza\t1\n".repeat(7000) }))).status).toBe(413);
  });
});

describe("/api/negocio", () => {
  it("PUT saves the data and keeps the prices", async () => {
    const res = await negocioRoute.PUT(json("/api/negocio", "PUT", business));
    expect(res.status).toBe(200);
    expect(await businessById(account().businessId)).toMatchObject({ name: "Climas del Bajío", validityDays: 20, industry: "Climas" });
    expect(await listCatalog(account().businessId)).toHaveLength(CATALOG.length);

    const badValue = await negocioRoute.PUT(json("/api/negocio", "PUT", { ...business, phone: "12" }));
    expect(badValue.status).toBe(400);
  });
});

describe("without a session or with another account", () => {
  const id = CATALOG[0].id;
  const all = (cookie: string) =>
    Promise.all([
      catalogoRoute.GET(json("/api/catalogo", "GET", undefined, cookie)),
      catalogoRoute.POST(json("/api/catalogo", "POST", newValue, cookie)),
      conceptoRoute.PATCH(json(`/api/catalogo/${id}`, "PATCH", newValue, cookie), ctxId(id)),
      conceptoRoute.DELETE(json(`/api/catalogo/${id}`, "DELETE", undefined, cookie), ctxId(id)),
      importarRoute.POST(json("/api/catalogo/importar", "POST", { text: "Resane\tm²\t40" }, cookie)),
      negocioRoute.PUT(json("/api/negocio", "PUT", business, cookie)),
    ]);

  it("without a session everything answers 401 and nothing changes", async () => {
    expect((await all("")).map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401]);
    expect(await listCatalog(account().businessId)).toEqual(CATALOG);
  });

  it("the prices and data of another business do not change", async () => {
    const { cookie } = await createAccount("vecino@ejemplo.mx", { prices: false });
    await all(cookie);
    expect(await listCatalog(account().businessId)).toEqual(CATALOG);
    expect((await businessById(account().businessId))?.name).not.toBe(business.name);
  });
});
