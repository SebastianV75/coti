import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quotesRoute from "@/app/api/quotes/route";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import * as pdfRoute from "@/app/api/quotes/[id]/pdf/route";
import { businessById } from "@/lib/business-store";
import { getDb, setDb } from "@/lib/db/cliente";
import { quotes } from "@/lib/db/esquema";
import { editQuote, getPublicQuote, transitionQuote, clientVersion } from "@/lib/quote-store";
import { MAX_PHOTO_BYTES } from "@/lib/schemas";
import { acceptAsClient, createAccount, ctxId, account, file, save, readIt, makeQuote, request, setupDb } from "./helpers";

setupDb();

// Dos cotizaciones de base: una con el anticipo pagado y otra enviada.
beforeEach(async () => {
  await save(makeQuote({ id: "pagada", folio: "COT-2026-0114", status: "deposit_paid", paidAt: new Date().toISOString() }));
  await save(makeQuote({ id: "sent", folio: "COT-2026-0117", status: "sent" }));
});

function post(form: FormData | BodyInit, headers?: HeadersInit) {
  return quotesRoute.POST(request("/api/quotes", { method: "POST", body: form, headers }));
}

function patch(id: string, body: unknown, raw = false) {
  return quoteRoute.PATCH(
    request(`/api/quotes/${id}`, {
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
    const res = await quotesRoute.GET(request("/api/quotes"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.quotes).toHaveLength(2);
  });

  it("solo trae el resumen: sin dirección, transcripción, partidas ni mensaje", async () => {
    await save(
      makeQuote({
        id: "listado-1",
        folio: "COT-2026-0950",
        status: "sent",
        sentAt: new Date().toISOString(),
        transcript: "Hola, soy Laura, vivo en Calle Secreta 99",
        missing: ["Revisar la azotea"],
        items: [{ description: "Pintura", quantity: 1, unit: "m²", unitPrice: 95, total: 95, unitCost: 58 }],
      })
    );
    const { quotes: listed } = await (await quotesRoute.GET(request("/api/quotes"))).json();
    const q = listed.find((x: { id: string }) => x.id === "listado-1");
    expect(Object.keys(q).sort()).toEqual(
      ["deposit", "client", "createdAt", "sentAt", "folio", "followUpAt", "id", "iva", "status", "subtotal", "total", "job"].sort()
    );
    expect(q.client).toEqual({ name: "Cliente Prueba", phone: "5213312345678" });
    expect(q.job).toEqual({ trade: "pintura", description: "Pintura interior" });
    const text = JSON.stringify(listed);
    expect(text).not.toMatch(/address|transcript|message|steps|items|missing|unitCost/);
    expect(text).not.toContain("Calle Secreta");

    // El detalle sigue completo.
    const detailText = await (await quoteRoute.GET(request(`/x`), ctxId("listado-1"))).json();
    expect(detailText.quote.client.address).toBe("Calle 1");
    expect(detailText.quote.transcript).toContain("Calle Secreta");
  });

  it("si la base no se puede leer responde 500 sin filtrar detalles", async () => {
    const req = request("/api/quotes");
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
    expect(body.quote.photos).toBe(1);
    expect(body.quote.total).toBeGreaterThan(0);
    // La pantalla de nueva cotización no usa la transcripción: no viaja en la respuesta.
    expect(body.quote).not.toHaveProperty("transcript");
    expect(body.quote.steps.length).toBeGreaterThan(0);

    const get = await quoteRoute.GET(request(`/api/quotes/${body.quote.id}`), ctxId(body.quote.id));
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
    expect((await (await quotesRoute.GET(request("/api/quotes"))).json()).quotes).toHaveLength(2);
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
    const list = await (await quotesRoute.GET(request("/api/quotes"))).json();
    expect(list.quotes).toHaveLength(2);
  });
});

describe("GET /api/quotes/[id]", () => {
  it("devuelve una cotización existente", async () => {
    const res = await quoteRoute.GET(request(`/api/quotes/pagada`), ctxId("pagada"));
    expect(res.status).toBe(200);
    expect((await res.json()).quote.folio).toBe("COT-2026-0114");
  });

  it("id inexistente → 404", async () => {
    const res = await quoteRoute.GET(request(`/api/quotes/nada`), ctxId("nada"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No encontramos esa cotización." });
  });

  it.each(["../data/quotes", "..%2f..%2fetc%2fpasswd", "a.b", "x".repeat(200)])("id raro %j → 400", async (bad) => {
    const res = await quoteRoute.GET(request(`/api/quotes/x`), ctxId(bad));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/inválido/);
  });
});

describe("PATCH/PUT /api/quotes/[id]", () => {
  it("rechaza con 413 un cuerpo de más de 8 KB sin cambiar nada", async () => {
    await save(makeQuote({ id: "p-big", status: "draft" }));
    const res = await patch("p-big", { status: "sent", filler: "x".repeat(10_000) });
    expect(res.status).toBe(413);
    expect((await readIt("p-big"))?.status).toBe("draft");
  });

  it("cambia el estado con una transición válida", async () => {
    await save(makeQuote({ id: "p1", status: "draft" }));
    const res = await patch("p1", { status: "sent" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote.status).toBe("sent");
  });

  it("registra pagadoAt al pagar el anticipo", async () => {
    await save(makeQuote({ id: "p2", status: "accepted" }));
    const body = await (await patch("p2", { status: "deposit_paid" })).json();
    expect(body.quote.status).toBe("deposit_paid");
    expect(body.quote.paidAt).toBeTruthy();
  });

  it("PUT hace lo mismo que PATCH", async () => {
    await save(makeQuote({ id: "p3", status: "draft" }));
    const res = await quoteRoute.PUT(
      request(`/api/quotes/p3`, { method: "PUT", body: JSON.stringify({ status: "lost" }) }),
      ctxId("p3")
    );
    expect(res.status).toBe(200);
  });

  it("estado no permitido → 400", async () => {
    const res = await patch("sent", { status: "volando" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Estado no permitido/);
  });

  it("transición inválida → 400 y no cambia nada", async () => {
    // Ya tiene el anticipo pagado
    const res = await patch("pagada", { status: "draft" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No se puede pasar/);
    const after = await (await quoteRoute.GET(request(`/x`), ctxId("pagada"))).json();
    expect(after.quote.status).toBe("deposit_paid");
  });

  it("una cotización perdida no se puede cobrar", async () => {
    await save(makeQuote({ id: "perdida-1", folio: "COT-2026-0951", status: "lost" }));
    const res = await patch("perdida-1", { status: "deposit_paid" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No se puede pasar/);
  });

  it("reabrir una perdida que ya se mandó la regresa a enviada, sin cambiar sus fechas", async () => {
    const dates = { sentAt: "2026-01-05T12:00:00.000Z", followUpAt: "2026-01-08T12:00:00.000Z" };
    await save(makeQuote({ id: "reabrir-1", folio: "COT-2026-0952", status: "lost", ...dates }));
    const bad = await patch("reabrir-1", { status: "draft" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/No se puede pasar/);
    const res = await patch("reabrir-1", { status: "sent" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote).toMatchObject({ status: "sent", ...dates });
  });

  it("reabrir una perdida que nunca se mandó solo la regresa a borrador", async () => {
    await save(makeQuote({ id: "reabrir-2", folio: "COT-2026-0953", status: "lost" }));
    expect((await patch("reabrir-2", { status: "sent" })).status).toBe(400);
    const res = await patch("reabrir-2", { status: "draft" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote.status).toBe("draft");
  });

  it("repetir el mismo estado es idempotente", async () => {
    const res = await patch("pagada", { status: "deposit_paid" });
    expect(res.status).toBe(200);
  });

  it("JSON mal formado → 400", async () => {
    const res = await patch("sent", "{no es json", true);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON válido/);
  });

  it("cuerpo vacío o sin estado → 400", async () => {
    expect((await patch("sent", "", true)).status).toBe(400);
    expect((await patch("sent", {})).status).toBe(400);
    expect((await patch("sent", null)).status).toBe(400);
  });

  it("id inexistente → 404; id raro → 400", async () => {
    expect((await patch("no-existe", { status: "sent" })).status).toBe(404);
    expect((await patch("../x", { status: "sent" })).status).toBe(400);
  });
});

describe("PATCH /api/quotes/[id] · renovar vencida", () => {
  const oldOne = () => new Date(Date.now() - 400 * 86_400_000).toISOString();

  it("renueva una enviada vencida", async () => {
    await save(makeQuote({ id: "ren1", status: "sent", createdAt: oldOne() }));
    const res = await patch("ren1", { renew: true });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.status).toBe("sent");
    expect(Date.now() - Date.parse(quote.createdAt)).toBeLessThan(60_000);
  });

  it("una vigente o de otro estado no se renueva; el cuerpo debe traer renovar: true", async () => {
    await save(makeQuote({ id: "ren2", status: "sent" }));
    await save(makeQuote({ id: "ren3", status: "accepted", createdAt: oldOne() }));
    for (const id of ["ren2", "ren3"]) {
      const res = await patch(id, { renew: true });
      expect(res.status, id).toBe(400);
      expect((await res.json()).error).toMatch(/ya venció/);
    }
    expect((await patch("ren2", { renew: "sí" })).status).toBe(400);
    expect((await patch("no-existe", { renew: true })).status).toBe(404);
  });
});

describe("PATCH /api/quotes/[id] · posponer seguimiento", () => {
  it("mueve la fecha sin cambiar el estado", async () => {
    await save(makeQuote({ id: "pos1", status: "sent", followUpAt: "2020-01-01T00:00:00Z" }));
    const res = await patch("pos1", { postponeDays: 2 });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.status).toBe("sent");
    expect(new Date(quote.followUpAt).getTime()).toBeGreaterThan(Date.now() + 1.9 * 86_400_000);
  });

  it("valida los días: entero entre 1 y 14", async () => {
    await save(makeQuote({ id: "pos2", status: "sent" }));
    for (const days of [0, -1, 15, 1.5, "2", null]) {
      const res = await patch("pos2", { postponeDays: days });
      expect(res.status, `posponerDias=${String(days)}`).toBe(400);
    }
  });

  it("una cotización que no espera respuesta no se pospone", async () => {
    await save(makeQuote({ id: "pos3", status: "deposit_paid" }));
    const res = await patch("pos3", { postponeDays: 2 });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/enviada o aceptada/);
  });

  it("id inexistente → 404", async () => {
    expect((await patch("no-existe", { postponeDays: 2 })).status).toBe(404);
  });
});

describe("PATCH /api/quotes/[id] · completar datos del cliente", () => {
  const missing = ["Falta el nombre del cliente.", "Falta el teléfono del cliente para mandarle la cotización.", "Mide en la visita."];
  const noDetails = { name: "", phone: "", address: "" };

  it("guarda nombre y teléfono normalizado, quita sus faltantes y no cambia el estado", async () => {
    await save(makeQuote({ id: "cd1", client: noDetails, missing }));
    const res = await patch("cd1", { client: { name: "  Laura   Mendoza ", phone: "33 1234 5678" } });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.client).toEqual({ name: "Laura Mendoza", phone: "523312345678", address: "" });
    expect(quote.missing).toEqual(["Mide en la visita."]);
    expect(quote.status).toBe("draft");
    expect((await readIt("cd1"))?.client.phone).toBe("523312345678");
  });

  it("acepta solo el teléfono", async () => {
    await save(makeQuote({ id: "cd2", client: { ...noDetails, name: "Ana" }, missing: [missing[1]] }));
    const res = await patch("cd2", { client: { phone: "3312345678" } });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.client.name).toBe("Ana");
    expect(quote.missing ?? []).toEqual([]);
  });

  it("datos inválidos → 400 con mensaje en español y no cambia nada", async () => {
    await save(makeQuote({ id: "cd3", client: noDetails, missing }));
    for (const [client, msg] of [
      [{ phone: "123" }, /10 dígitos/],
      [{ name: " " }, /nombre del cliente/],
      [{}, /al menos el nombre o el teléfono/],
      ["Laura", /objeto/],
    ] as const) {
      const res = await patch("cd3", { client });
      expect(res.status, JSON.stringify(client)).toBe(400);
      expect((await res.json()).error).toMatch(msg);
    }
    expect((await readIt("cd3"))?.client).toEqual(noDetails);
    expect((await readIt("cd3"))?.missing).toEqual(missing);
  });

  it("una cotización con anticipo pagado o perdida no se edita", async () => {
    for (const status of ["deposit_paid", "lost"]) {
      await save(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}10`, status, client: noDetails }));
      const res = await patch(`cd-${status}`, { client: { name: "Ana" } });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/anticipo pagado o perdida/);
      expect((await readIt(`cd-${status}`))?.client.name).toBe("");
    }
  });

  it("id inexistente → 404; id raro → 400", async () => {
    expect((await patch("no-existe", { client: { name: "Ana" } })).status).toBe(404);
    expect((await patch("../x", { client: { name: "Ana" } })).status).toBe(400);
  });

  it("rechaza con 413 un cuerpo de más de 8 KB", async () => {
    await save(makeQuote({ id: "cd4", client: noDetails }));
    const res = await patch("cd4", { client: { name: "Ana" }, filler: "x".repeat(10_000) });
    expect(res.status).toBe(413);
    expect((await readIt("cd4"))?.client.name).toBe("");
  });
});

describe("GET /api/quotes/[id]/pdf", () => {
  it("descarga un PDF con las cabeceras correctas", async () => {
    const res = await pdfRoute.GET(request(`/api/quotes/pagada/pdf`), ctxId("pagada"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="COT-2026-0114.pdf"');
    const buf = new Uint8Array(await res.arrayBuffer());
    expect(Number(res.headers.get("content-length"))).toBe(buf.byteLength);
    expect(Buffer.from(buf.slice(0, 5)).toString()).toBe("%PDF-");
    expect((await PDFDocument.load(buf)).getPageCount()).toBe(1);
  });

  it("?download=1 fuerza la descarga", async () => {
    const res = await pdfRoute.GET(request(`/api/quotes/pagada/pdf?download=1`), ctxId("pagada"));
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="COT-2026-0114\.pdf"$/);
  });

  it("limpia el folio para la cabecera", async () => {
    await save(makeQuote({ id: "raro", folio: 'COT "2026"\r\nX-Evil: 1/ñ' }));
    const res = await pdfRoute.GET(request(`/api/quotes/raro/pdf`), ctxId("raro"));
    expect(res.status).toBe(200);
    const cd = res.headers.get("content-disposition")!;
    expect(cd).toMatch(/^inline; filename="[A-Za-z0-9._-]+\.pdf"$/);
    expect(res.headers.get("x-evil")).toBeNull();
  });

  it("id inexistente → 404 JSON limpio", async () => {
    const res = await pdfRoute.GET(request(`/api/quotes/nada/pdf`), ctxId("nada"));
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ error: "No encontramos esa cotización." });
  });

  it("id raro → 400", async () => {
    const res = await pdfRoute.GET(request(`/api/quotes/x/pdf`), ctxId("../../etc/passwd"));
    expect(res.status).toBe(400);
  });
});

describe("GET /api/quotes/[id]/pdf con ETag", () => {
  const get = (headers: Record<string, string> = {}) =>
    pdfRoute.GET(request(`/api/quotes/pagada/pdf`, { headers }), ctxId("pagada"));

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
    await getDb().update(quotes).set({ status: "lost" }).where(eq(quotes.id, "pagada"));
    const res = await get({ "if-none-match": etag });
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).not.toBe(etag);
  });
});

describe("costos privados en la API", () => {
  it("GET de lista y de una cotización no traen unitCost", async () => {
    await save(
      makeQuote({
        id: "p-costo",
        status: "draft",
        items: [{ description: "Minisplit", quantity: 1, unit: "servicio", unitPrice: 3500, total: 3500, unitCost: 2100 }],
      })
    );
    const one = await (await quoteRoute.GET(request(`/api/quotes/p-costo`), ctxId("p-costo"))).json();
    expect(one.quote.items[0].unitPrice).toBe(3500);
    expect(JSON.stringify(one)).not.toContain("unitCost");
    const list = await (await quotesRoute.GET(request("/api/quotes"))).json();
    expect(JSON.stringify(list)).not.toContain("unitCost");
    expect((await readIt("p-costo"))?.items[0].unitCost).toBe(2100);
  });
});

describe("sin sesión", () => {
  const noSession = { cookie: "" };

  it("ninguna ruta del negocio responde", async () => {
    const form = new FormData();
    form.append("note", "pintar sala");
    const responses = await Promise.all([
      quotesRoute.GET(request("/api/quotes", noSession)),
      quotesRoute.POST(request("/api/quotes", { ...noSession, method: "POST", body: form })),
      quoteRoute.GET(request("/api/quotes/enviada", noSession), ctxId("sent")),
      quoteRoute.PATCH(request("/api/quotes/enviada", { ...noSession, method: "PATCH", body: '{"status":"perdida"}' }), ctxId("sent")),
      quoteRoute.DELETE(request("/api/quotes/enviada", { ...noSession, method: "DELETE" }), ctxId("sent")),
    ]);
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(Object.keys(await res.json())).toEqual(["error"]);
    }
    expect((await readIt("sent"))?.status).toBe("sent");
  });

  it("una cookie inventada tampoco sirve", async () => {
    const name = account().cookie.split("=")[0];
    const res = await quotesRoute.GET(request("/api/quotes", { cookie: `${name}=inventada.firma` }));
    expect(res.status).toBe(401);
  });

  it("el PDF sí abre: es el link que recibe el cliente", async () => {
    const res = await pdfRoute.GET(request("/api/quotes/enviada/pdf", noSession), ctxId("sent"));
    expect(res.status).toBe(200);
  });
});

describe("separación entre negocios", () => {
  it("otra cuenta no ve, cambia ni borra lo que no es suyo", async () => {
    await save(makeQuote({ id: "mia", folio: "COT-2026-0300" }));
    const { cookie } = await createAccount("vecino@ejemplo.mx");

    expect((await (await quotesRoute.GET(request("/api/quotes", { cookie }))).json()).quotes).toEqual([]);
    expect((await quoteRoute.GET(request("/api/quotes/mia", { cookie }), ctxId("mia"))).status).toBe(404);
    for (const change of [
      { status: "sent" },
      { client: { name: "Intruso" } },
      { postponeDays: 2 },
      { lineItems: [{ lineItem: 0, quantity: 1 }] },
    ]) {
      const res = await quoteRoute.PATCH(
        request("/api/quotes/mia", { cookie, method: "PATCH", body: JSON.stringify(change) }),
        ctxId("mia")
      );
      expect(res.status, JSON.stringify(change)).toBe(404);
    }
    expect((await quoteRoute.DELETE(request("/api/quotes/mia", { cookie, method: "DELETE" }), ctxId("mia"))).status).toBe(404);

    const mine = await readIt("mia");
    expect(mine?.status).toBe("draft");
    expect(mine?.client.name).toBe("Cliente Prueba");
  });
});

describe("DELETE /api/quotes/[id]", () => {
  const erase = (id: string) => quoteRoute.DELETE(request(`/api/quotes/${id}`, { method: "DELETE" }), ctxId(id));

  it("borra un borrador", async () => {
    await save(makeQuote({ id: "b1" }));
    expect((await erase("b1")).status).toBe(200);
    expect(await readIt("b1")).toBeUndefined();
  });

  it("una que ya se mandó se conserva", async () => {
    expect((await erase("sent")).status).toBe(400);
    expect(await readIt("sent")).toBeDefined();
  });

  it("id inexistente → 404", async () => {
    expect((await erase("no-existe")).status).toBe(404);
  });
});

describe("POST /api/pagar/[id]/aceptar · el cliente acepta desde su link", () => {
  const accept = (id: string) => acceptAsClient(id);

  it("acepta sin cuenta, y repetirlo no cambia nada", async () => {
    expect((await accept("sent")).status).toBe(200);
    const first = await readIt("sent");
    expect(first?.status).toBe("accepted");
    expect(first?.acceptedByClient).toBe(true);
    expect((await accept("sent")).status).toBe(200);
    expect((await readIt("sent"))?.acceptedAt).toBe(first?.acceptedAt);
  });

  it("la respuesta no trae costos ni datos privados", async () => {
    await save(
      makeQuote({
        id: "costo",
        status: "sent",
        transcript: "nota privada",
        items: [{ description: "Pintura", quantity: 1, unit: "m²", unitPrice: 95, total: 95, unitCost: 58 }],
      })
    );
    const text = JSON.stringify(await (await accept("costo")).json());
    expect(text).not.toMatch(/costo(Unitario)?"|nota privada|transcripcion/);
  });

  it("perdida o vencida → no se acepta", async () => {
    const { validityDays } = (await businessById(account().businessId))!;
    const oldOne = new Date(Date.now() - (validityDays + 2) * 86_400_000).toISOString();
    await save(makeQuote({ id: "lost", folio: "COT-2026-0401", status: "lost" }));
    await save(makeQuote({ id: "overdue", folio: "COT-2026-0402", status: "sent", createdAt: oldOne }));
    for (const id of ["lost", "overdue"]) {
      expect((await accept(id)).status, id).toBe(400);
      expect((await readIt(id))?.status).not.toBe("accepted");
    }
  });

  it("un borrador no se acepta aunque el cliente tenga el link", async () => {
    await save(makeQuote({ id: "draft", folio: "COT-2026-0403", status: "draft" }));
    expect((await accept("draft")).status).toBe(400);
    expect((await readIt("draft"))?.status).toBe("draft");
  });

  it("si el negocio cambió la cotización después de que el cliente la abrió, no se da por aceptada", async () => {
    const view = (await getPublicQuote("sent"))!.quote;
    const viewVersion = clientVersion(view);
    // El negocio sube la cantidad mientras el cliente tiene la página abierta.
    const edited = await editQuote(account().businessId, "sent", { lineItems: [{ lineItem: 0, quantity: view.items[0].quantity + 5 }] }, []);
    expect(edited.ok).toBe(true);
    const res = await acceptAsClient("sent", { version: viewVersion });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Recargue/);
    expect((await readIt("sent"))?.status).toBe("sent");
    // Con la versión nueva en pantalla sí se acepta.
    expect((await accept("sent")).status).toBe(200);
  });

  it("sin la versión que vio el cliente no se acepta", async () => {
    expect((await acceptAsClient("sent", { version: "" })).status).toBe(409);
    expect((await readIt("sent"))?.status).toBe("sent");
  });

  it("id inexistente → 404; id raro → 400", async () => {
    expect((await accept("no-existe")).status).toBe(404);
    expect((await accept("../x")).status).toBe(400);
  });
});

describe("una cotización en $0.00", () => {
  beforeEach(async () => {
    await save(makeQuote({ id: "cero", items: [], subtotal: 0, iva: 0, total: 0, deposit: 0 }));
  });

  it("no se manda ni se acepta", async () => {
    const res = await patch("cero", { status: "sent" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/\$0\.00/);
    const accepts = await acceptAsClient("cero");
    expect(accepts.status).toBe(400);
    expect((await readIt("cero"))?.status).toBe("draft");
  });

  it("sí se puede marcar como perdida", async () => {
    const change = await transitionQuote(account().businessId, "cero", "lost", () => true);
    expect(change.ok).toBe(true);
  });
});
