import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quotesRoute from "@/app/api/quotes/route";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import * as pdfRoute from "@/app/api/quotes/[id]/pdf/route";
import { negocioPorId } from "@/lib/business-store";
import { getDb, setDb } from "@/lib/db/cliente";
import { cotizaciones } from "@/lib/db/esquema";
import { editarCotizacion, getQuotePublica, transitionQuote, versionCliente } from "@/lib/quote-store";
import { MAX_PHOTO_BYTES } from "@/lib/schemas";
import { aceptarComoCliente, crearCuenta, ctxId, cuenta, file, guardar, leer, makeQuote, pedir, setupDb } from "./helpers";

setupDb();

// Dos cotizaciones de base: una con el anticipo pagado y otra enviada.
beforeEach(async () => {
  await guardar(makeQuote({ id: "pagada", folio: "COT-2026-0114", status: "anticipo_pagado", pagadoAt: new Date().toISOString() }));
  await guardar(makeQuote({ id: "enviada", folio: "COT-2026-0117", status: "enviada" }));
});

function post(form: FormData | BodyInit, headers?: HeadersInit) {
  return quotesRoute.POST(pedir("/api/quotes", { method: "POST", body: form, headers }));
}

function patch(id: string, body: unknown, raw = false) {
  return quoteRoute.PATCH(
    pedir(`/api/quotes/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: raw ? (body as string) : JSON.stringify(body),
    }),
    ctxId(id)
  );
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("GET /api/quotes", () => {
  it("lista las cotizaciones", async () => {
    const res = await quotesRoute.GET(pedir("/api/quotes"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.quotes).toHaveLength(2);
  });

  it("solo trae el resumen: sin dirección, transcripción, partidas ni mensaje", async () => {
    await guardar(
      makeQuote({
        id: "listado-1",
        folio: "COT-2026-0950",
        status: "enviada",
        enviadaAt: new Date().toISOString(),
        transcripcion: "Hola, soy Laura, vivo en Calle Secreta 99",
        faltantes: ["Revisar la azotea"],
        items: [{ descripcion: "Pintura", cantidad: 1, unidad: "m²", precioUnitario: 95, total: 95, costoUnitario: 58 }],
      })
    );
    const { quotes } = await (await quotesRoute.GET(pedir("/api/quotes"))).json();
    const q = quotes.find((x: { id: string }) => x.id === "listado-1");
    expect(Object.keys(q).sort()).toEqual(
      ["anticipo", "cliente", "createdAt", "enviadaAt", "folio", "followUpAt", "id", "iva", "status", "subtotal", "total", "trabajo"].sort()
    );
    expect(q.cliente).toEqual({ nombre: "Cliente Prueba", telefono: "5213312345678" });
    expect(q.trabajo).toEqual({ oficio: "pintura", descripcion: "Pintura interior" });
    const texto = JSON.stringify(quotes);
    expect(texto).not.toMatch(/direccion|transcripcion|mensaje|steps|items|faltantes|costo/);
    expect(texto).not.toContain("Calle Secreta");

    // El detalle sigue completo.
    const detalle = await (await quoteRoute.GET(pedir(`/x`), ctxId("listado-1"))).json();
    expect(detalle.quote.cliente.direccion).toBe("Calle 1");
    expect(detalle.quote.transcripcion).toContain("Calle Secreta");
  });

  it("si la base no se puede leer responde 500 sin filtrar detalles", async () => {
    const req = pedir("/api/quotes");
    const db = getDb();
    setDb({
      ...db,
      select: () => {
        throw new Error('relation "cotizaciones" does not exist at postgres://coti:clave@db');
      },
    } as unknown as typeof db);
    const res = await quotesRoute.GET(req);
    setDb(db);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["error"]);
    expect(body.error).not.toMatch(/relation|postgres|clave/);
  });
});

describe("POST /api/quotes", () => {
  it("crea una cotización en modo demo y la guarda", async () => {
    const form = new FormData();
    form.append("photos", new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "a.jpg", { type: "image/jpeg" }));
    form.append("audio", file("nota.webm", "audio/webm;codecs=opus"));
    form.append("note", "azotea de 78 m2");
    const res = await post(form);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.demo).toBe(true);
    expect(body.quote.folio).toMatch(/^COT-\d{4}-\d{4}$/);
    expect(body.quote.fotos).toBe(1);
    expect(body.quote.total).toBeGreaterThan(0);
    // La pantalla de nueva cotización no usa la transcripción: no viaja en la respuesta.
    expect(body.quote).not.toHaveProperty("transcripcion");
    expect(body.quote.steps.length).toBeGreaterThan(0);

    const get = await quoteRoute.GET(pedir(`/api/quotes/${body.quote.id}`), ctxId(body.quote.id));
    expect(get.status).toBe(200);
    expect((await get.json()).quote.folio).toBe(body.quote.folio);
  });

  it("rechaza un texto renombrado a .png con 400 y no guarda nada", async () => {
    const form = new FormData();
    form.append("photos", file("falso.png", "image/png", "no soy una foto"));
    form.append("note", "pintar sala");
    const res = await post(form);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/"falso\.png" no es una foto/);
    expect((await (await quotesRoute.GET(pedir("/api/quotes"))).json()).quotes).toHaveLength(2);
  });

  it("dos POST simultáneos reciben folios distintos", async () => {
    const mk = () => {
      const f = new FormData();
      f.append("note", "pintar sala");
      return post(f);
    };
    const [a, b] = await Promise.all([mk(), mk()]);
    const fa = (await a.json()).quote.folio;
    const fb = (await b.json()).quote.folio;
    expect(fa).not.toBe(fb);
  });

  it("sin contenido → 400 con mensaje", async () => {
    const res = await post(new FormData());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/al menos una foto/);
  });

  it("tipo de archivo no válido → 400", async () => {
    const form = new FormData();
    form.append("photos", file("virus.exe", "application/x-msdownload"));
    const res = await post(form);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/no es válida/);
  });

  it("foto demasiado grande → 413", async () => {
    const form = new FormData();
    form.append("photos", file("grande.jpg", "image/jpeg", MAX_PHOTO_BYTES + 1));
    const res = await post(form);
    expect(res.status).toBe(413);
    expect((await res.json()).error).toMatch(/pesa más de/);
  });

  it("cuerpo declarado demasiado grande → 413 sin leerlo", async () => {
    const res = await post("x", { "content-length": String(500 * 1024 * 1024), "content-type": "text/plain" });
    expect(res.status).toBe(413);
  });

  it("cuerpo que no es un formulario → 400", async () => {
    const res = await post("esto no es un formulario", { "content-type": "text/plain" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No pude leer la solicitud/);
  });

  it("multipart mal formado → 400", async () => {
    const res = await post("--x\r\nbasura sin cierre", { "content-type": "multipart/form-data; boundary=x" });
    expect(res.status).toBe(400);
  });

  it("no guarda nada cuando la validación falla", async () => {
    await post(new FormData());
    const list = await (await quotesRoute.GET(pedir("/api/quotes"))).json();
    expect(list.quotes).toHaveLength(2);
  });
});

describe("GET /api/quotes/[id]", () => {
  it("devuelve una cotización existente", async () => {
    const res = await quoteRoute.GET(pedir(`/api/quotes/pagada`), ctxId("pagada"));
    expect(res.status).toBe(200);
    expect((await res.json()).quote.folio).toBe("COT-2026-0114");
  });

  it("id inexistente → 404", async () => {
    const res = await quoteRoute.GET(pedir(`/api/quotes/nada`), ctxId("nada"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No encontramos esa cotización." });
  });

  it.each(["../data/quotes", "..%2f..%2fetc%2fpasswd", "a.b", "x".repeat(200)])("id raro %j → 400", async (bad) => {
    const res = await quoteRoute.GET(pedir(`/api/quotes/x`), ctxId(bad));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/inválido/);
  });
});

describe("PATCH/PUT /api/quotes/[id]", () => {
  it("rechaza con 413 un cuerpo de más de 8 KB sin cambiar nada", async () => {
    await guardar(makeQuote({ id: "p-big", status: "borrador" }));
    const res = await patch("p-big", { status: "enviada", relleno: "x".repeat(10_000) });
    expect(res.status).toBe(413);
    expect((await leer("p-big"))?.status).toBe("borrador");
  });

  it("cambia el estado con una transición válida", async () => {
    await guardar(makeQuote({ id: "p1", status: "borrador" }));
    const res = await patch("p1", { status: "enviada" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote.status).toBe("enviada");
  });

  it("registra pagadoAt al pagar el anticipo", async () => {
    await guardar(makeQuote({ id: "p2", status: "aceptada" }));
    const body = await (await patch("p2", { status: "anticipo_pagado" })).json();
    expect(body.quote.status).toBe("anticipo_pagado");
    expect(body.quote.pagadoAt).toBeTruthy();
  });

  it("PUT hace lo mismo que PATCH", async () => {
    await guardar(makeQuote({ id: "p3", status: "borrador" }));
    const res = await quoteRoute.PUT(
      pedir(`/api/quotes/p3`, { method: "PUT", body: JSON.stringify({ status: "perdida" }) }),
      ctxId("p3")
    );
    expect(res.status).toBe(200);
  });

  it("estado no permitido → 400", async () => {
    const res = await patch("enviada", { status: "volando" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Estado no permitido/);
  });

  it("transición inválida → 400 y no cambia nada", async () => {
    // Ya tiene el anticipo pagado
    const res = await patch("pagada", { status: "borrador" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No se puede pasar/);
    const after = await (await quoteRoute.GET(pedir(`/x`), ctxId("pagada"))).json();
    expect(after.quote.status).toBe("anticipo_pagado");
  });

  it("una cotización perdida no se puede cobrar", async () => {
    await guardar(makeQuote({ id: "perdida-1", folio: "COT-2026-0951", status: "perdida" }));
    const res = await patch("perdida-1", { status: "anticipo_pagado" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No se puede pasar/);
  });

  it("reabrir una perdida que ya se mandó la regresa a enviada, sin cambiar sus fechas", async () => {
    const fechas = { enviadaAt: "2026-01-05T12:00:00.000Z", followUpAt: "2026-01-08T12:00:00.000Z" };
    await guardar(makeQuote({ id: "reabrir-1", folio: "COT-2026-0952", status: "perdida", ...fechas }));
    const mal = await patch("reabrir-1", { status: "borrador" });
    expect(mal.status).toBe(400);
    expect((await mal.json()).error).toMatch(/No se puede pasar/);
    const res = await patch("reabrir-1", { status: "enviada" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote).toMatchObject({ status: "enviada", ...fechas });
  });

  it("reabrir una perdida que nunca se mandó solo la regresa a borrador", async () => {
    await guardar(makeQuote({ id: "reabrir-2", folio: "COT-2026-0953", status: "perdida" }));
    expect((await patch("reabrir-2", { status: "enviada" })).status).toBe(400);
    const res = await patch("reabrir-2", { status: "borrador" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote.status).toBe("borrador");
  });

  it("repetir el mismo estado es idempotente", async () => {
    const res = await patch("pagada", { status: "anticipo_pagado" });
    expect(res.status).toBe(200);
  });

  it("JSON mal formado → 400", async () => {
    const res = await patch("enviada", "{no es json", true);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON válido/);
  });

  it("cuerpo vacío o sin estado → 400", async () => {
    expect((await patch("enviada", "", true)).status).toBe(400);
    expect((await patch("enviada", {})).status).toBe(400);
    expect((await patch("enviada", null)).status).toBe(400);
  });

  it("id inexistente → 404; id raro → 400", async () => {
    expect((await patch("no-existe", { status: "enviada" })).status).toBe(404);
    expect((await patch("../x", { status: "enviada" })).status).toBe(400);
  });
});

describe("PATCH /api/quotes/[id] · renovar vencida", () => {
  const vieja = () => new Date(Date.now() - 400 * 86_400_000).toISOString();

  it("renueva una enviada vencida", async () => {
    await guardar(makeQuote({ id: "ren1", status: "enviada", createdAt: vieja() }));
    const res = await patch("ren1", { renovar: true });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.status).toBe("enviada");
    expect(Date.now() - Date.parse(quote.createdAt)).toBeLessThan(60_000);
  });

  it("una vigente o de otro estado no se renueva; el cuerpo debe traer renovar: true", async () => {
    await guardar(makeQuote({ id: "ren2", status: "enviada" }));
    await guardar(makeQuote({ id: "ren3", status: "aceptada", createdAt: vieja() }));
    for (const id of ["ren2", "ren3"]) {
      const res = await patch(id, { renovar: true });
      expect(res.status, id).toBe(400);
      expect((await res.json()).error).toMatch(/ya venció/);
    }
    expect((await patch("ren2", { renovar: "sí" })).status).toBe(400);
    expect((await patch("no-existe", { renovar: true })).status).toBe(404);
  });
});

describe("PATCH /api/quotes/[id] · posponer seguimiento", () => {
  it("mueve la fecha sin cambiar el estado", async () => {
    await guardar(makeQuote({ id: "pos1", status: "enviada", followUpAt: "2020-01-01T00:00:00Z" }));
    const res = await patch("pos1", { posponerDias: 2 });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.status).toBe("enviada");
    expect(new Date(quote.followUpAt).getTime()).toBeGreaterThan(Date.now() + 1.9 * 86_400_000);
  });

  it("valida los días: entero entre 1 y 14", async () => {
    await guardar(makeQuote({ id: "pos2", status: "enviada" }));
    for (const dias of [0, -1, 15, 1.5, "2", null]) {
      const res = await patch("pos2", { posponerDias: dias });
      expect(res.status, `posponerDias=${String(dias)}`).toBe(400);
    }
  });

  it("una cotización que no espera respuesta no se pospone", async () => {
    await guardar(makeQuote({ id: "pos3", status: "anticipo_pagado" }));
    const res = await patch("pos3", { posponerDias: 2 });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/enviada o aceptada/);
  });

  it("id inexistente → 404", async () => {
    expect((await patch("no-existe", { posponerDias: 2 })).status).toBe(404);
  });
});

describe("PATCH /api/quotes/[id] · completar datos del cliente", () => {
  const faltantes = ["Falta el nombre del cliente.", "Falta el teléfono del cliente para mandarle la cotización.", "Mide en la visita."];
  const sinDatos = { nombre: "", telefono: "", direccion: "" };

  it("guarda nombre y teléfono normalizado, quita sus faltantes y no cambia el estado", async () => {
    await guardar(makeQuote({ id: "cd1", cliente: sinDatos, faltantes }));
    const res = await patch("cd1", { cliente: { nombre: "  Laura   Mendoza ", telefono: "33 1234 5678" } });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.cliente).toEqual({ nombre: "Laura Mendoza", telefono: "523312345678", direccion: "" });
    expect(quote.faltantes).toEqual(["Mide en la visita."]);
    expect(quote.status).toBe("borrador");
    expect((await leer("cd1"))?.cliente.telefono).toBe("523312345678");
  });

  it("acepta solo el teléfono", async () => {
    await guardar(makeQuote({ id: "cd2", cliente: { ...sinDatos, nombre: "Ana" }, faltantes: [faltantes[1]] }));
    const res = await patch("cd2", { cliente: { telefono: "3312345678" } });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.cliente.nombre).toBe("Ana");
    expect(quote.faltantes ?? []).toEqual([]);
  });

  it("datos inválidos → 400 con mensaje en español y no cambia nada", async () => {
    await guardar(makeQuote({ id: "cd3", cliente: sinDatos, faltantes }));
    for (const [cliente, msg] of [
      [{ telefono: "123" }, /10 dígitos/],
      [{ nombre: " " }, /nombre del cliente/],
      [{}, /al menos el nombre o el teléfono/],
      ["Laura", /objeto/],
    ] as const) {
      const res = await patch("cd3", { cliente });
      expect(res.status, JSON.stringify(cliente)).toBe(400);
      expect((await res.json()).error).toMatch(msg);
    }
    expect((await leer("cd3"))?.cliente).toEqual(sinDatos);
    expect((await leer("cd3"))?.faltantes).toEqual(faltantes);
  });

  it("una cotización con anticipo pagado o perdida no se edita", async () => {
    for (const status of ["anticipo_pagado", "perdida"]) {
      await guardar(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}10`, status, cliente: sinDatos }));
      const res = await patch(`cd-${status}`, { cliente: { nombre: "Ana" } });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/anticipo pagado o perdida/);
      expect((await leer(`cd-${status}`))?.cliente.nombre).toBe("");
    }
  });

  it("id inexistente → 404; id raro → 400", async () => {
    expect((await patch("no-existe", { cliente: { nombre: "Ana" } })).status).toBe(404);
    expect((await patch("../x", { cliente: { nombre: "Ana" } })).status).toBe(400);
  });

  it("rechaza con 413 un cuerpo de más de 8 KB", async () => {
    await guardar(makeQuote({ id: "cd4", cliente: sinDatos }));
    const res = await patch("cd4", { cliente: { nombre: "Ana" }, relleno: "x".repeat(10_000) });
    expect(res.status).toBe(413);
    expect((await leer("cd4"))?.cliente.nombre).toBe("");
  });
});

describe("GET /api/quotes/[id]/pdf", () => {
  it("descarga un PDF con las cabeceras correctas", async () => {
    const res = await pdfRoute.GET(pedir(`/api/quotes/pagada/pdf`), ctxId("pagada"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="COT-2026-0114.pdf"');
    const buf = new Uint8Array(await res.arrayBuffer());
    expect(Number(res.headers.get("content-length"))).toBe(buf.byteLength);
    expect(Buffer.from(buf.slice(0, 5)).toString()).toBe("%PDF-");
    expect((await PDFDocument.load(buf)).getPageCount()).toBe(1);
  });

  it("?download=1 fuerza la descarga", async () => {
    const res = await pdfRoute.GET(pedir(`/api/quotes/pagada/pdf?download=1`), ctxId("pagada"));
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="COT-2026-0114\.pdf"$/);
  });

  it("limpia el folio para la cabecera", async () => {
    await guardar(makeQuote({ id: "raro", folio: 'COT "2026"\r\nX-Evil: 1/ñ' }));
    const res = await pdfRoute.GET(pedir(`/api/quotes/raro/pdf`), ctxId("raro"));
    expect(res.status).toBe(200);
    const cd = res.headers.get("content-disposition")!;
    expect(cd).toMatch(/^inline; filename="[A-Za-z0-9._-]+\.pdf"$/);
    expect(res.headers.get("x-evil")).toBeNull();
  });

  it("id inexistente → 404 JSON limpio", async () => {
    const res = await pdfRoute.GET(pedir(`/api/quotes/nada/pdf`), ctxId("nada"));
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ error: "No encontramos esa cotización." });
  });

  it("id raro → 400", async () => {
    const res = await pdfRoute.GET(pedir(`/api/quotes/x/pdf`), ctxId("../../etc/passwd"));
    expect(res.status).toBe(400);
  });
});

describe("GET /api/quotes/[id]/pdf con ETag", () => {
  const get = (headers: Record<string, string> = {}) =>
    pdfRoute.GET(pedir(`/api/quotes/pagada/pdf`, { headers }), ctxId("pagada"));

  it("manda ETag y pide revalidar en cada uso", async () => {
    const res = await get();
    expect(res.headers.get("etag")).toMatch(/^"[\w-]+"$/);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
  });

  it("responde 304 sin cuerpo si el ETag coincide (también el débil)", async () => {
    const etag = (await get()).headers.get("etag")!;
    for (const h of [etag, `W/${etag}`, `"otro", ${etag}`, "*"]) {
      const res = await get({ "if-none-match": h });
      expect(res.status).toBe(304);
      expect(res.headers.get("etag")).toBe(etag);
      expect(await res.text()).toBe("");
    }
  });

  it("si la cotización cambia, el ETag cambia y se manda el PDF completo", async () => {
    const etag = (await get()).headers.get("etag")!;
    await getDb().update(cotizaciones).set({ status: "perdida" }).where(eq(cotizaciones.id, "pagada"));
    const res = await get({ "if-none-match": etag });
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).not.toBe(etag);
  });
});

describe("costos privados en la API", () => {
  it("GET de lista y de una cotización no traen costoUnitario", async () => {
    await guardar(
      makeQuote({
        id: "p-costo",
        status: "borrador",
        items: [{ descripcion: "Minisplit", cantidad: 1, unidad: "servicio", precioUnitario: 3500, total: 3500, costoUnitario: 2100 }],
      })
    );
    const uno = await (await quoteRoute.GET(pedir(`/api/quotes/p-costo`), ctxId("p-costo"))).json();
    expect(uno.quote.items[0].precioUnitario).toBe(3500);
    expect(JSON.stringify(uno)).not.toContain("costoUnitario");
    const lista = await (await quotesRoute.GET(pedir("/api/quotes"))).json();
    expect(JSON.stringify(lista)).not.toContain("costoUnitario");
    expect((await leer("p-costo"))?.items[0].costoUnitario).toBe(2100);
  });
});

describe("sin sesión", () => {
  const sinSesion = { cookie: "" };

  it("ninguna ruta del negocio responde", async () => {
    const form = new FormData();
    form.append("note", "pintar sala");
    const respuestas = await Promise.all([
      quotesRoute.GET(pedir("/api/quotes", sinSesion)),
      quotesRoute.POST(pedir("/api/quotes", { ...sinSesion, method: "POST", body: form })),
      quoteRoute.GET(pedir("/api/quotes/enviada", sinSesion), ctxId("enviada")),
      quoteRoute.PATCH(pedir("/api/quotes/enviada", { ...sinSesion, method: "PATCH", body: '{"status":"perdida"}' }), ctxId("enviada")),
      quoteRoute.DELETE(pedir("/api/quotes/enviada", { ...sinSesion, method: "DELETE" }), ctxId("enviada")),
    ]);
    for (const res of respuestas) {
      expect(res.status).toBe(401);
      expect(Object.keys(await res.json())).toEqual(["error"]);
    }
    expect((await leer("enviada"))?.status).toBe("enviada");
  });

  it("una cookie inventada tampoco sirve", async () => {
    const nombre = cuenta().cookie.split("=")[0];
    const res = await quotesRoute.GET(pedir("/api/quotes", { cookie: `${nombre}=inventada.firma` }));
    expect(res.status).toBe(401);
  });

  it("el PDF sí abre: es el link que recibe el cliente", async () => {
    const res = await pdfRoute.GET(pedir("/api/quotes/enviada/pdf", sinSesion), ctxId("enviada"));
    expect(res.status).toBe(200);
  });
});

describe("separación entre negocios", () => {
  it("otra cuenta no ve, cambia ni borra lo que no es suyo", async () => {
    await guardar(makeQuote({ id: "mia", folio: "COT-2026-0300" }));
    const { cookie } = await crearCuenta("vecino@ejemplo.mx");

    expect((await (await quotesRoute.GET(pedir("/api/quotes", { cookie }))).json()).quotes).toEqual([]);
    expect((await quoteRoute.GET(pedir("/api/quotes/mia", { cookie }), ctxId("mia"))).status).toBe(404);
    for (const cambio of [
      { status: "enviada" },
      { cliente: { nombre: "Intruso" } },
      { posponerDias: 2 },
      { partidas: [{ partida: 0, cantidad: 1 }] },
    ]) {
      const res = await quoteRoute.PATCH(
        pedir("/api/quotes/mia", { cookie, method: "PATCH", body: JSON.stringify(cambio) }),
        ctxId("mia")
      );
      expect(res.status, JSON.stringify(cambio)).toBe(404);
    }
    expect((await quoteRoute.DELETE(pedir("/api/quotes/mia", { cookie, method: "DELETE" }), ctxId("mia"))).status).toBe(404);

    const mia = await leer("mia");
    expect(mia?.status).toBe("borrador");
    expect(mia?.cliente.nombre).toBe("Cliente Prueba");
  });
});

describe("DELETE /api/quotes/[id]", () => {
  const borrar = (id: string) => quoteRoute.DELETE(pedir(`/api/quotes/${id}`, { method: "DELETE" }), ctxId(id));

  it("borra un borrador", async () => {
    await guardar(makeQuote({ id: "b1" }));
    expect((await borrar("b1")).status).toBe(200);
    expect(await leer("b1")).toBeUndefined();
  });

  it("una que ya se mandó se conserva", async () => {
    expect((await borrar("enviada")).status).toBe(400);
    expect(await leer("enviada")).toBeDefined();
  });

  it("id inexistente → 404", async () => {
    expect((await borrar("no-existe")).status).toBe(404);
  });
});

describe("POST /api/pagar/[id]/aceptar · el cliente acepta desde su link", () => {
  const aceptar = (id: string) => aceptarComoCliente(id);

  it("acepta sin cuenta, y repetirlo no cambia nada", async () => {
    expect((await aceptar("enviada")).status).toBe(200);
    const primera = await leer("enviada");
    expect(primera?.status).toBe("aceptada");
    expect(primera?.aceptadaPorCliente).toBe(true);
    expect((await aceptar("enviada")).status).toBe(200);
    expect((await leer("enviada"))?.aceptadaAt).toBe(primera?.aceptadaAt);
  });

  it("la respuesta no trae costos ni datos privados", async () => {
    await guardar(
      makeQuote({
        id: "costo",
        status: "enviada",
        transcripcion: "nota privada",
        items: [{ descripcion: "Pintura", cantidad: 1, unidad: "m²", precioUnitario: 95, total: 95, costoUnitario: 58 }],
      })
    );
    const texto = JSON.stringify(await (await aceptar("costo")).json());
    expect(texto).not.toMatch(/costo(Unitario)?"|nota privada|transcripcion/);
  });

  it("perdida o vencida → no se acepta", async () => {
    const { vigenciaDias } = (await negocioPorId(cuenta().negocioId))!;
    const vieja = new Date(Date.now() - (vigenciaDias + 2) * 86_400_000).toISOString();
    await guardar(makeQuote({ id: "perdida", folio: "COT-2026-0401", status: "perdida" }));
    await guardar(makeQuote({ id: "vencida", folio: "COT-2026-0402", status: "enviada", createdAt: vieja }));
    for (const id of ["perdida", "vencida"]) {
      expect((await aceptar(id)).status, id).toBe(400);
      expect((await leer(id))?.status).not.toBe("aceptada");
    }
  });

  it("un borrador no se acepta aunque el cliente tenga el link", async () => {
    await guardar(makeQuote({ id: "borrador", folio: "COT-2026-0403", status: "borrador" }));
    expect((await aceptar("borrador")).status).toBe(400);
    expect((await leer("borrador"))?.status).toBe("borrador");
  });

  it("si el negocio cambió la cotización después de que el cliente la abrió, no se da por aceptada", async () => {
    const vista = (await getQuotePublica("enviada"))!.quote;
    const versionVista = versionCliente(vista);
    // El negocio sube la cantidad mientras el cliente tiene la página abierta.
    const editada = await editarCotizacion(cuenta().negocioId, "enviada", { partidas: [{ partida: 0, cantidad: vista.items[0].cantidad + 5 }] }, []);
    expect(editada.ok).toBe(true);
    const res = await aceptarComoCliente("enviada", { version: versionVista });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Recargue/);
    expect((await leer("enviada"))?.status).toBe("enviada");
    // Con la versión nueva en pantalla sí se acepta.
    expect((await aceptar("enviada")).status).toBe(200);
  });

  it("sin la versión que vio el cliente no se acepta", async () => {
    expect((await aceptarComoCliente("enviada", { version: "" })).status).toBe(409);
    expect((await leer("enviada"))?.status).toBe("enviada");
  });

  it("id inexistente → 404; id raro → 400", async () => {
    expect((await aceptar("no-existe")).status).toBe(404);
    expect((await aceptar("../x")).status).toBe(400);
  });
});

describe("una cotización en $0.00", () => {
  beforeEach(async () => {
    await guardar(makeQuote({ id: "cero", items: [], subtotal: 0, iva: 0, total: 0, anticipo: 0 }));
  });

  it("no se manda ni se acepta", async () => {
    const res = await patch("cero", { status: "enviada" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/\$0\.00/);
    const acepta = await aceptarComoCliente("cero");
    expect(acepta.status).toBe(400);
    expect((await leer("cero"))?.status).toBe("borrador");
  });

  it("sí se puede marcar como perdida", async () => {
    const cambio = await transitionQuote(cuenta().negocioId, "cero", "perdida", () => true);
    expect(cambio.ok).toBe(true);
  });
});
