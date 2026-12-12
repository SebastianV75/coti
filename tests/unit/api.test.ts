import { promises as fs } from "fs";
import path from "path";
import { PDFDocument } from "pdf-lib";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quotesRoute from "@/app/api/quotes/route";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import * as pdfRoute from "@/app/api/quotes/[id]/pdf/route";
import { getQuote, insertQuote, updateQuote } from "@/lib/db";
import { MAX_PHOTO_BYTES } from "@/lib/schemas";
import { file, makeQuote, setupTempData } from "./helpers";

const ctx = setupTempData();
const BASE = "http://localhost:3000";

const ctxId = (id: string) => ({ params: Promise.resolve({ id }) });

function post(form: FormData | BodyInit, headers?: HeadersInit) {
  return quotesRoute.POST(new NextRequest(`${BASE}/api/quotes`, { method: "POST", body: form, headers }));
}

function patch(id: string, body: unknown, raw = false) {
  return quoteRoute.PATCH(
    new NextRequest(`${BASE}/api/quotes/${id}`, {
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
    const res = await quotesRoute.GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.quotes).toHaveLength(4);
  });

  it("si la base no se puede leer responde 500 sin filtrar detalles", async () => {
    await fs.mkdir(path.join(ctx.dir, "quotes.json"));
    const res = await quotesRoute.GET();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["error"]);
    expect(body.error).not.toMatch(/EISDIR|quotes\.json|at /);
  });
});

describe("POST /api/quotes", () => {
  it("crea una cotización en modo demo y la guarda", async () => {
    const form = new FormData();
    form.append("photos", file("a.jpg", "image/jpeg"));
    form.append("audio", file("nota.webm", "audio/webm;codecs=opus"));
    form.append("note", "azotea de 78 m2");
    const res = await post(form);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.demo).toBe(true);
    expect(body.quote.folio).toMatch(/^COT-\d{4}-\d{4}$/);
    expect(body.quote.fotos).toBe(1);
    expect(body.quote.total).toBeGreaterThan(0);

    const get = await quoteRoute.GET(new NextRequest(`${BASE}/api/quotes/${body.quote.id}`), ctxId(body.quote.id));
    expect(get.status).toBe(200);
    expect((await get.json()).quote.folio).toBe(body.quote.folio);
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
    const list = await (await quotesRoute.GET()).json();
    expect(list.quotes).toHaveLength(4);
  });
});

describe("GET /api/quotes/[id]", () => {
  it("devuelve una cotización existente", async () => {
    const res = await quoteRoute.GET(new NextRequest(`${BASE}/api/quotes/seed-1`), ctxId("seed-1"));
    expect(res.status).toBe(200);
    expect((await res.json()).quote.folio).toBe("COT-2026-0114");
  });

  it("id inexistente → 404", async () => {
    const res = await quoteRoute.GET(new NextRequest(`${BASE}/api/quotes/nada`), ctxId("nada"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No encontramos esa cotización." });
  });

  it.each(["../data/quotes", "..%2f..%2fetc%2fpasswd", "a.b", "x".repeat(200)])("id raro %j → 400", async (bad) => {
    const res = await quoteRoute.GET(new NextRequest(`${BASE}/api/quotes/x`), ctxId(bad));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/inválido/);
  });
});

describe("PATCH/PUT /api/quotes/[id]", () => {
  it("rechaza con 413 un cuerpo de más de 4 KB sin cambiar nada", async () => {
    await insertQuote(makeQuote({ id: "p-big", status: "borrador" }));
    const res = await patch("p-big", { status: "enviada", relleno: "x".repeat(10_000) });
    expect(res.status).toBe(413);
    expect((await getQuote("p-big"))?.status).toBe("borrador");
  });

  it("cambia el estado con una transición válida", async () => {
    await insertQuote(makeQuote({ id: "p1", status: "borrador" }));
    const res = await patch("p1", { status: "enviada" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote.status).toBe("enviada");
  });

  it("registra pagadoAt al pagar el anticipo", async () => {
    await insertQuote(makeQuote({ id: "p2", status: "aceptada" }));
    const body = await (await patch("p2", { status: "anticipo_pagado" })).json();
    expect(body.quote.status).toBe("anticipo_pagado");
    expect(body.quote.pagadoAt).toBeTruthy();
  });

  it("PUT hace lo mismo que PATCH", async () => {
    await insertQuote(makeQuote({ id: "p3", status: "borrador" }));
    const res = await quoteRoute.PUT(
      new NextRequest(`${BASE}/api/quotes/p3`, { method: "PUT", body: JSON.stringify({ status: "perdida" }) }),
      ctxId("p3")
    );
    expect(res.status).toBe(200);
  });

  it("estado no permitido → 400", async () => {
    const res = await patch("seed-2", { status: "volando" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Estado no permitido/);
  });

  it("transición inválida → 400 y no cambia nada", async () => {
    // seed-1 ya tiene el anticipo pagado
    const res = await patch("seed-1", { status: "borrador" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No se puede pasar/);
    const after = await (await quoteRoute.GET(new NextRequest(`${BASE}/x`), ctxId("seed-1"))).json();
    expect(after.quote.status).toBe("anticipo_pagado");
  });

  it("repetir el mismo estado es idempotente", async () => {
    const res = await patch("seed-1", { status: "anticipo_pagado" });
    expect(res.status).toBe(200);
  });

  it("JSON mal formado → 400", async () => {
    const res = await patch("seed-2", "{no es json", true);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON válido/);
  });

  it("cuerpo vacío o sin estado → 400", async () => {
    expect((await patch("seed-2", "", true)).status).toBe(400);
    expect((await patch("seed-2", {})).status).toBe(400);
    expect((await patch("seed-2", null)).status).toBe(400);
  });

  it("id inexistente → 404; id raro → 400", async () => {
    expect((await patch("no-existe", { status: "enviada" })).status).toBe(404);
    expect((await patch("../x", { status: "enviada" })).status).toBe(400);
  });
});

describe("PATCH /api/quotes/[id] · posponer seguimiento", () => {
  it("mueve la fecha sin cambiar el estado", async () => {
    await insertQuote(makeQuote({ id: "pos1", status: "enviada", followUpAt: "2020-01-01T00:00:00Z" }));
    const res = await patch("pos1", { posponerDias: 2 });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.status).toBe("enviada");
    expect(new Date(quote.followUpAt).getTime()).toBeGreaterThan(Date.now() + 1.9 * 86_400_000);
  });

  it("valida los días: entero entre 1 y 14", async () => {
    await insertQuote(makeQuote({ id: "pos2", status: "enviada" }));
    for (const dias of [0, -1, 15, 1.5, "2", null]) {
      const res = await patch("pos2", { posponerDias: dias });
      expect(res.status, `posponerDias=${String(dias)}`).toBe(400);
    }
  });

  it("una cotización que no espera respuesta no se pospone", async () => {
    await insertQuote(makeQuote({ id: "pos3", status: "anticipo_pagado" }));
    const res = await patch("pos3", { posponerDias: 2 });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/enviada o aceptada/);
  });

  it("id inexistente → 404", async () => {
    expect((await patch("no-existe", { posponerDias: 2 })).status).toBe(404);
  });

  it("las cotizaciones de ejemplo siguen protegidas: 403 con el aviso de la demo", async () => {
    vi.stubEnv("COTI_PROTECT_SEEDS", "true");
    const res = await patch("seed-2", { posponerDias: 2 });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/ejemplo/);
    vi.unstubAllEnvs();
  });
});

describe("GET /api/quotes/[id]/pdf", () => {
  it("descarga un PDF con las cabeceras correctas", async () => {
    const res = await pdfRoute.GET(new NextRequest(`${BASE}/api/quotes/seed-1/pdf`), ctxId("seed-1"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="COT-2026-0114.pdf"');
    const buf = new Uint8Array(await res.arrayBuffer());
    expect(Number(res.headers.get("content-length"))).toBe(buf.byteLength);
    expect(Buffer.from(buf.slice(0, 5)).toString()).toBe("%PDF-");
    expect((await PDFDocument.load(buf)).getPageCount()).toBe(1);
  });

  it("?download=1 fuerza la descarga", async () => {
    const res = await pdfRoute.GET(new NextRequest(`${BASE}/api/quotes/seed-1/pdf?download=1`), ctxId("seed-1"));
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="COT-2026-0114\.pdf"$/);
  });

  it("limpia el folio para la cabecera", async () => {
    await insertQuote(makeQuote({ id: "raro", folio: 'COT "2026"\r\nX-Evil: 1/ñ' }));
    const res = await pdfRoute.GET(new NextRequest(`${BASE}/api/quotes/raro/pdf`), ctxId("raro"));
    expect(res.status).toBe(200);
    const cd = res.headers.get("content-disposition")!;
    expect(cd).toMatch(/^inline; filename="[A-Za-z0-9._-]+\.pdf"$/);
    expect(res.headers.get("x-evil")).toBeNull();
  });

  it("id inexistente → 404 JSON limpio", async () => {
    const res = await pdfRoute.GET(new NextRequest(`${BASE}/api/quotes/nada/pdf`), ctxId("nada"));
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ error: "No encontramos esa cotización." });
  });

  it("id raro → 400", async () => {
    const res = await pdfRoute.GET(new NextRequest(`${BASE}/api/quotes/x/pdf`), ctxId("../../etc/passwd"));
    expect(res.status).toBe(400);
  });
});

describe("GET /api/quotes/[id]/pdf con ETag", () => {
  const get = (headers: Record<string, string> = {}) =>
    pdfRoute.GET(new NextRequest(`${BASE}/api/quotes/seed-1/pdf`, { headers }), ctxId("seed-1"));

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
    await updateQuote("seed-1", { status: "perdida" });
    const res = await get({ "if-none-match": etag });
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).not.toBe(etag);
  });
});
