import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quotesRoute from "@/app/api/quotes/route";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import * as pdfRoute from "@/app/api/quotes/[id]/pdf/route";
import { businessById } from "@/lib/business-store";
import { getDb, setDb } from "@/lib/db/client";
import { quotes } from "@/lib/db/schema";
import { acceptExtraVerbally, createExtra } from "@/lib/extras-store";
import { editQuote, getPublicQuote, transitionQuote, clientVersion } from "@/lib/quote-store";
import { MAX_PHOTO_BYTES } from "@/lib/schemas";
import { acceptAsClient, createAccount, ctxId, account, file, save, readStored, makeQuote, request, setupDb } from "./helpers";

setupDb();

// Two base quotes: one with the deposit paid and one sent.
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
  it("lists the quotes", async () => {
    const res = await quotesRoute.GET(request("/api/quotes"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.quotes).toHaveLength(2);
  });

  it("supports paginated, filtered, searched and today views without breaking the default response", async () => {
    await save(
      makeQuote({
        id: "vieja-buscada",
        folio: "COT-2026-0050",
        status: "closed",
        createdAt: "2025-01-01T12:00:00.000Z",
        client: { name: "Ana Prueba 50", phone: "525510000050", address: "Calle 50" },
        total: 42000,
      })
    );
    await save(
      makeQuote({
        id: "pendiente-hoy",
        folio: "COT-2026-0051",
        status: "sent",
        createdAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
        sentAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
        followUpAt: new Date(Date.now() - 86_400_000).toISOString(),
      })
    );

    const paged = await (await quotesRoute.GET(request("/api/quotes?limit=2&offset=0"))).json();
    expect(paged.quotes).toHaveLength(2);
    expect(paged.total).toBe(4);
    expect(paged.hasMore).toBe(true);
    expect(paged.allCounts).toEqual({ deposit_paid: 1, sent: 2, closed: 1 });

    const byFolio = await (await quotesRoute.GET(request("/api/quotes?q=COT-2026-0050&limit=50"))).json();
    expect(byFolio.quotes.map((x: { id: string }) => x.id)).toEqual(["vieja-buscada"]);
    expect(byFolio.counts).toEqual({ closed: 1 });
    expect(byFolio.matchTotal).toBe(1);

    const byStatus = await (await quotesRoute.GET(request("/api/quotes?status=sent&limit=50"))).json();
    expect(byStatus.quotes).toHaveLength(2);
    expect(byStatus.total).toBe(2);

    const today = await (await quotesRoute.GET(request("/api/quotes?view=today&offset=0&limit=1"))).json();
    expect(today.items).toHaveLength(1);
    expect(today.items[0].quote.id).toBe("pendiente-hoy");
    expect(today.total).toBeGreaterThanOrEqual(1);
  });

  it("filters overdue sent quotes via ?status=overdue, keeps non-sent old quotes out, isolates businesses, and handles unknown status safely", async () => {
    const oldDate = new Date(Date.now() - 40 * 86_400_000).toISOString();
    const recentDate = new Date(Date.now() - 2 * 86_400_000).toISOString();

    await save(
      makeQuote({
        id: "ov-1",
        folio: "COT-2026-0501",
        status: "sent",
        createdAt: oldDate,
        sentAt: oldDate,
        client: { name: "Carlos Vencido Uno", phone: "525511110001", address: "Calle 1" },
      })
    );
    await save(
      makeQuote({
        id: "ov-2",
        folio: "COT-2026-0502",
        status: "sent",
        createdAt: new Date(Date.now() - 35 * 86_400_000).toISOString(),
        sentAt: oldDate,
        client: { name: "Elena Vencida Dos", phone: "525511110002", address: "Calle 2" },
      })
    );
    // Old quotes in every non-sent status must never count as overdue.
    for (const [idx, status] of (["draft", "accepted", "deposit_paid", "finished", "closed", "lost"] as const).entries()) {
      await save(
        makeQuote({
          id: `old-${status}`,
          folio: `COT-2026-060${idx + 1}`,
          status,
          createdAt: oldDate,
          ...(status !== "draft" ? { sentAt: oldDate } : {}),
          ...(status === "deposit_paid" ? { paidAt: oldDate } : {}),
          ...(status === "finished" ? { paidAt: oldDate, finishedAt: oldDate } : {}),
          ...(status === "closed" ? { paidAt: oldDate, finishedAt: oldDate, closedAt: oldDate } : {}),
        })
      );
    }
    // Frozen terms validityDays=5 makes a 6-day-old sent quote overdue even though business validity is 15.
    await save(
      makeQuote({
        id: "ov-frozen",
        folio: "COT-2026-0503",
        status: "sent",
        createdAt: new Date(Date.now() - 6 * 86_400_000).toISOString(),
        sentAt: recentDate,
        terms: { validityDays: 5, paymentTerms: "50%", warranty: "1 año" },
        client: { name: "Marco Corto", phone: "525511110003", address: "Calle 3" },
      })
    );

    // Another business's overdue quote must never leak into this account.
    const other = await createAccount("otro-vencido@ejemplo.mx", { prices: false });
    await save(
      makeQuote({
        id: "ajena-vencida",
        folio: "COT-2026-0999",
        status: "sent",
        createdAt: oldDate,
        sentAt: oldDate,
        client: { name: "Cliente Ajeno", phone: "525599990000", address: "Calle Ajena" },
      }),
      other.businessId
    );

    // ?status=overdue returns only the 3 overdue sent quotes of this business.
    const overdueRes = await quotesRoute.GET(request("/api/quotes?status=overdue&limit=2&offset=0"));
    expect(overdueRes.status).toBe(200);
    const overduePage1 = await overdueRes.json();
    expect(overduePage1.total).toBe(3);
    expect(overduePage1.quotes).toHaveLength(2);
    expect(overduePage1.hasMore).toBe(true);
    expect(overduePage1.quotes.every((q: { status: string; overdue?: boolean }) => q.status === "sent" && q.overdue === true)).toBe(true);
    expect(overduePage1.quotes.some((q: { id: string }) => q.id === "ajena-vencida")).toBe(false);
    // All chip counts add up to matchTotal (base 2 + 2 ov + 6 old non-sent + 1 ov-frozen = 11).
    expect(overduePage1.matchTotal).toBe(11);
    const sumCounts = Object.values(overduePage1.allCounts as Record<string, number>).reduce((a, b) => a + b, 0);
    expect(sumCounts).toBe(11);
    expect(overduePage1.allCounts.overdue).toBe(3);
    // Only the base "sent" quote is still valid.
    expect(overduePage1.allCounts.sent).toBe(1);

    // Page 2 of overdue.
    const overduePage2 = await (await quotesRoute.GET(request("/api/quotes?status=overdue&limit=2&offset=2"))).json();
    expect(overduePage2.quotes).toHaveLength(1);
    expect(overduePage2.hasMore).toBe(false);

    // ?status=sent excludes overdue quotes.
    const sentOnly = await (await quotesRoute.GET(request("/api/quotes?status=sent&limit=50"))).json();
    expect(sentOnly.quotes.map((q: { id: string }) => q.id)).toEqual(["sent"]);
    expect(sentOnly.total).toBe(1);

    // Search + overdue filter.
    const searched = await (await quotesRoute.GET(request("/api/quotes?status=overdue&q=Carlos&limit=50"))).json();
    expect(searched.quotes.map((q: { id: string }) => q.id)).toEqual(["ov-1"]);
    expect(searched.total).toBe(1);
    expect(searched.counts).toEqual({ overdue: 1 });

    // Unknown status values still answer 200 safely by falling back to "all".
    for (const bad of ["unknown", "vencida", "__proto__", "constructor"]) {
      const res = await quotesRoute.GET(request(`/api/quotes?status=${encodeURIComponent(bad)}&limit=50`));
      expect(res.status, bad).toBe(200);
      const body = await res.json();
      expect(body.total, bad).toBe(11);
    }
  });

  it("keeps extrasTotal in summaries and finds a quote by its total with accepted extras", async () => {
    const base = makeQuote({ id: "con-extra", folio: "COT-2026-0200", status: "deposit_paid", total: 10000, deposit: 5000 });
    await save(base);
    expect((await createExtra(account().businessId, "con-extra", { id: "ex-1", concept: "Salida extra", total: 8765 })).ok).toBe(true);
    expect((await acceptExtraVerbally(account().businessId, "con-extra", "ex-1")).ok).toBe(true);

    const all = await (await quotesRoute.GET(request("/api/quotes"))).json();
    const summary = all.quotes.find((x: { id: string }) => x.id === "con-extra");
    expect(summary.extrasTotal).toBe(8765);

    const byTotal = await (await quotesRoute.GET(request("/api/quotes?q=18765&limit=50"))).json();
    expect(byTotal.quotes.map((x: { id: string }) => x.id)).toEqual(["con-extra"]);
    expect(byTotal.quotes[0].extrasTotal).toBe(8765);
  });

  it("returns only the summary: no address, transcript, line items or message", async () => {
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
      ["deposit", "client", "createdAt", "sentAt", "folio", "followUpAt", "id", "iva", "status", "subtotal", "total", "extrasTotal", "job", "views"].sort()
    );
    expect(q.client).toEqual({ name: "Cliente Prueba", phone: "5213312345678" });
    expect(q.job).toEqual({ trade: "pintura", description: "Pintura interior" });
    const text = JSON.stringify(listed);
    expect(text).not.toMatch(/address|transcript|message|steps|items|missing|unitCost/);
    expect(text).not.toContain("Calle Secreta");

    // The detail is still complete.
    const detail = await (await quoteRoute.GET(request(`/x`), ctxId("listado-1"))).json();
    expect(detail.quote.client.address).toBe("Calle 1");
    expect(detail.quote.transcript).toContain("Calle Secreta");
  });

  it("if the database cannot be read it answers 500 without leaking details", async () => {
    const req = request("/api/quotes");
    const db = getDb();
    setDb({
      ...db,
      select: () => {
        throw new Error('relation "quotes" does not exist at postgres://coti:password@db');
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
  it("creates a quote in demo mode and saves it", async () => {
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
    // The new quote screen does not use the transcript: it does not travel in the response.
    expect(body.quote).not.toHaveProperty("transcript");
    expect(body.quote.steps.length).toBeGreaterThan(0);

    const get = await quoteRoute.GET(request(`/api/quotes/${body.quote.id}`), ctxId(body.quote.id));
    expect(get.status).toBe(200);
    expect((await get.json()).quote.folio).toBe(body.quote.folio);
  });

  it("rejects a text renamed to .png with 400 and saves nothing", async () => {
    const form = new FormData();
    form.append("photos", file("falso.png", "image/png", "no soy una foto"));
    form.append("note", "pintar sala");
    const res = await post(form);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/"falso\.png" no es una foto/);
    expect((await (await quotesRoute.GET(request("/api/quotes"))).json()).quotes).toHaveLength(2);
  });

  it("two simultaneous POSTs get different folios", async () => {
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

  it("no content → 400 with message", async () => {
    const res = await post(new FormData());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/al menos una foto/);
  });

  it("invalid file type → 400", async () => {
    const form = new FormData();
    form.append("photos", file("virus.exe", "application/x-msdownload"));
    const res = await post(form);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/no es válida/);
  });

  it("photo too large → 413", async () => {
    const form = new FormData();
    form.append("photos", file("grande.jpg", "image/jpeg", MAX_PHOTO_BYTES + 1));
    const res = await post(form);
    expect(res.status).toBe(413);
    expect((await res.json()).error).toMatch(/pesa más de/);
  });

  it("declared body too large → 413 without reading it", async () => {
    const res = await post("x", { "content-length": String(500 * 1024 * 1024), "content-type": "text/plain" });
    expect(res.status).toBe(413);
  });

  it("body that is not a form → 400", async () => {
    const res = await post("esto no es un formulario", { "content-type": "text/plain" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No pude leer la solicitud/);
  });

  it("malformed multipart → 400", async () => {
    const res = await post("--x\r\nbasura sin cierre", { "content-type": "multipart/form-data; boundary=x" });
    expect(res.status).toBe(400);
  });

  it("saves nothing when validation fails", async () => {
    await post(new FormData());
    const list = await (await quotesRoute.GET(request("/api/quotes"))).json();
    expect(list.quotes).toHaveLength(2);
  });
});

describe("GET /api/quotes/[id]", () => {
  it("returns an existing quote", async () => {
    const res = await quoteRoute.GET(request(`/api/quotes/pagada`), ctxId("pagada"));
    expect(res.status).toBe(200);
    expect((await res.json()).quote.folio).toBe("COT-2026-0114");
  });

  it("nonexistent id → 404", async () => {
    const res = await quoteRoute.GET(request(`/api/quotes/nada`), ctxId("nada"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No encontramos esa cotización." });
  });

  it.each(["../data/quotes", "..%2f..%2fetc%2fpasswd", "a.b", "x".repeat(200)])("odd id %j → 400", async (bad) => {
    const res = await quoteRoute.GET(request(`/api/quotes/x`), ctxId(bad));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/inválido/);
  });
});

describe("PATCH/PUT /api/quotes/[id]", () => {
  it("rejects with 413 a body over 24 KB without changing anything", async () => {
    await save(makeQuote({ id: "p-big", status: "draft" }));
    const res = await patch("p-big", { status: "sent", filler: "x".repeat(25_000) });
    expect(res.status).toBe(413);
    expect((await readStored("p-big"))?.status).toBe("draft");
  });

  it("changes the status with a valid transition", async () => {
    await save(makeQuote({ id: "p1", status: "draft" }));
    const res = await patch("p1", { status: "sent" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote.status).toBe("sent");
  });

  it("records paidAt when the deposit is paid", async () => {
    await save(makeQuote({ id: "p2", status: "accepted" }));
    const body = await (await patch("p2", { status: "deposit_paid" })).json();
    expect(body.quote.status).toBe("deposit_paid");
    expect(body.quote.paidAt).toBeTruthy();
  });

  it("PUT does the same as PATCH", async () => {
    await save(makeQuote({ id: "p3", status: "draft" }));
    const res = await quoteRoute.PUT(
      request(`/api/quotes/p3`, { method: "PUT", body: JSON.stringify({ status: "lost" }) }),
      ctxId("p3")
    );
    expect(res.status).toBe(200);
  });

  it("disallowed status → 400", async () => {
    const res = await patch("sent", { status: "volando" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Estado no permitido/);
  });

  it("invalid transition → 400 and nothing changes", async () => {
    // It already has the deposit paid
    const res = await patch("pagada", { status: "draft" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No se puede pasar/);
    const after = await (await quoteRoute.GET(request(`/x`), ctxId("pagada"))).json();
    expect(after.quote.status).toBe("deposit_paid");
  });

  it("a lost quote cannot be charged", async () => {
    await save(makeQuote({ id: "perdida-1", folio: "COT-2026-0951", status: "lost" }));
    const res = await patch("perdida-1", { status: "deposit_paid" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/No se puede pasar/);
  });

  it("reopening a lost quote that was already sent returns it to sent, without changing its dates", async () => {
    const dates = { sentAt: "2026-01-05T12:00:00.000Z", followUpAt: "2026-01-08T12:00:00.000Z" };
    await save(makeQuote({ id: "reabrir-1", folio: "COT-2026-0952", status: "lost", ...dates }));
    const bad = await patch("reabrir-1", { status: "draft" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/No se puede pasar/);
    const res = await patch("reabrir-1", { status: "sent" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote).toMatchObject({ status: "sent", ...dates });
  });

  it("reopening a lost quote that was never sent only returns it to draft", async () => {
    await save(makeQuote({ id: "reabrir-2", folio: "COT-2026-0953", status: "lost" }));
    expect((await patch("reabrir-2", { status: "sent" })).status).toBe(400);
    const res = await patch("reabrir-2", { status: "draft" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote.status).toBe("draft");
  });

  it("repeating the same status is idempotent", async () => {
    const res = await patch("pagada", { status: "deposit_paid" });
    expect(res.status).toBe(200);
  });

  it("malformed JSON → 400", async () => {
    const res = await patch("sent", "{no es json", true);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON válido/);
  });

  it("empty body or no status → 400", async () => {
    expect((await patch("sent", "", true)).status).toBe(400);
    expect((await patch("sent", {})).status).toBe(400);
    expect((await patch("sent", null)).status).toBe(400);
  });

  it("nonexistent id → 404; odd id → 400", async () => {
    expect((await patch("no-existe", { status: "sent" })).status).toBe(404);
    expect((await patch("../x", { status: "sent" })).status).toBe(400);
  });
});

describe("PATCH /api/quotes/[id] · renew expired", () => {
  const oldDate = () => new Date(Date.now() - 400 * 86_400_000).toISOString();

  it("renews an expired sent quote", async () => {
    await save(makeQuote({ id: "ren1", status: "sent", createdAt: oldDate() }));
    const res = await patch("ren1", { renew: true });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.status).toBe("sent");
    expect(Date.now() - Date.parse(quote.createdAt)).toBeLessThan(60_000);
  });

  it("a valid one or one in another status is not renewed; the body must carry renew: true", async () => {
    await save(makeQuote({ id: "ren2", status: "sent" }));
    await save(makeQuote({ id: "ren3", status: "accepted", createdAt: oldDate() }));
    for (const id of ["ren2", "ren3"]) {
      const res = await patch(id, { renew: true });
      expect(res.status, id).toBe(400);
      expect((await res.json()).error).toMatch(/ya venció/);
    }
    expect((await patch("ren2", { renew: "sí" })).status).toBe(400);
    expect((await patch("no-existe", { renew: true })).status).toBe(404);
  });
});

describe("PATCH /api/quotes/[id] · key precedence", () => {
  it("the first action key wins: postponeDays before status, and its schema decides", async () => {
    await save(makeQuote({ id: "prec1", status: "sent" }));
    const res = await patch("prec1", { postponeDays: 2, status: "lost" });
    expect(res.status).toBe(200);
    expect((await res.json()).quote.status).toBe("sent");
    expect((await patch("prec1", { postponeDays: 99, renew: true })).status).toBe(400);
  });
});

describe("PATCH /api/quotes/[id] · postpone follow-up", () => {
  it("moves the date without changing the status", async () => {
    await save(makeQuote({ id: "pos1", status: "sent", followUpAt: "2020-01-01T00:00:00Z" }));
    const res = await patch("pos1", { postponeDays: 2 });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.status).toBe("sent");
    expect(new Date(quote.followUpAt).getTime()).toBeGreaterThan(Date.now() + 1.9 * 86_400_000);
  });

  it("validates the days: integer between 1 and 14", async () => {
    await save(makeQuote({ id: "pos2", status: "sent" }));
    for (const days of [0, -1, 15, 1.5, "2", null]) {
      const res = await patch("pos2", { postponeDays: days });
      expect(res.status, `postponeDays=${String(days)}`).toBe(400);
    }
  });

  it("a quote that is not waiting for an answer is not postponed", async () => {
    await save(makeQuote({ id: "pos3", status: "deposit_paid" }));
    const res = await patch("pos3", { postponeDays: 2 });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/enviada o aceptada/);
  });

  it("nonexistent id → 404", async () => {
    expect((await patch("no-existe", { postponeDays: 2 })).status).toBe(404);
  });
});

describe("PATCH /api/quotes/[id] · complete client details", () => {
  const missing = ["Falta el nombre del cliente.", "Falta el teléfono del cliente para mandarle la cotización.", "Mide en la visita."];
  const noDetails = { name: "", phone: "", address: "" };

  it("saves name and normalized phone, removes their missing items and does not change the status", async () => {
    await save(makeQuote({ id: "cd1", client: noDetails, missing }));
    const res = await patch("cd1", { client: { name: "  Laura   Mendoza ", phone: "33 1234 5678" } });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.client).toEqual({ name: "Laura Mendoza", phone: "523312345678", address: "" });
    expect(quote.missing).toEqual(["Mide en la visita."]);
    expect(quote.status).toBe("draft");
    expect((await readStored("cd1"))?.client.phone).toBe("523312345678");
  });

  it("accepts only the phone", async () => {
    await save(makeQuote({ id: "cd2", client: { ...noDetails, name: "Ana" }, missing: [missing[1]] }));
    const res = await patch("cd2", { client: { phone: "3312345678" } });
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote.client.name).toBe("Ana");
    expect(quote.missing ?? []).toEqual([]);
  });

  it("invalid data → 400 with a message in Spanish and nothing changes", async () => {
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
    expect((await readStored("cd3"))?.client).toEqual(noDetails);
    expect((await readStored("cd3"))?.missing).toEqual(missing);
  });

  it("a quote with the deposit paid or lost is not edited", async () => {
    for (const status of ["deposit_paid", "lost"]) {
      await save(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}10`, status, client: noDetails }));
      const res = await patch(`cd-${status}`, { client: { name: "Ana" } });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/anticipo pagado o perdida/);
      expect((await readStored(`cd-${status}`))?.client.name).toBe("");
    }
  });

  it("nonexistent id → 404; odd id → 400", async () => {
    expect((await patch("no-existe", { client: { name: "Ana" } })).status).toBe(404);
    expect((await patch("../x", { client: { name: "Ana" } })).status).toBe(400);
  });

  it("rejects with 413 a body over 24 KB", async () => {
    await save(makeQuote({ id: "cd4", client: noDetails }));
    const res = await patch("cd4", { client: { name: "Ana" }, filler: "x".repeat(25_000) });
    expect(res.status).toBe(413);
    expect((await readStored("cd4"))?.client.name).toBe("");
  });
});

describe("GET /api/quotes/[id]/pdf", () => {
  it("downloads a PDF with the right headers", async () => {
    const res = await pdfRoute.GET(request(`/api/quotes/pagada/pdf`), ctxId("pagada"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="COT-2026-0114.pdf"');
    const buf = new Uint8Array(await res.arrayBuffer());
    expect(Number(res.headers.get("content-length"))).toBe(buf.byteLength);
    expect(Buffer.from(buf.slice(0, 5)).toString()).toBe("%PDF-");
    expect((await PDFDocument.load(buf)).getPageCount()).toBe(1);
  });

  it("?download=1 forces the download", async () => {
    const res = await pdfRoute.GET(request(`/api/quotes/pagada/pdf?download=1`), ctxId("pagada"));
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="COT-2026-0114\.pdf"$/);
  });

  it("cleans the folio for the header", async () => {
    await save(makeQuote({ id: "raro", folio: 'COT "2026"\r\nX-Evil: 1/ñ' }));
    const res = await pdfRoute.GET(request(`/api/quotes/raro/pdf`), ctxId("raro"));
    expect(res.status).toBe(200);
    const cd = res.headers.get("content-disposition")!;
    expect(cd).toMatch(/^inline; filename="[A-Za-z0-9._-]+\.pdf"$/);
    expect(res.headers.get("x-evil")).toBeNull();
  });

  it("nonexistent id → clean JSON 404", async () => {
    const res = await pdfRoute.GET(request(`/api/quotes/nada/pdf`), ctxId("nada"));
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ error: "No encontramos esa cotización." });
  });

  it("odd id → 400", async () => {
    const res = await pdfRoute.GET(request(`/api/quotes/x/pdf`), ctxId("../../etc/passwd"));
    expect(res.status).toBe(400);
  });
});

describe("GET /api/quotes/[id]/pdf with ETag", () => {
  const get = (headers: Record<string, string> = {}) =>
    pdfRoute.GET(request(`/api/quotes/pagada/pdf`, { headers }), ctxId("pagada"));

  it("sends an ETag and asks to revalidate on every use", async () => {
    const res = await get();
    expect(res.headers.get("etag")).toMatch(/^"[\w-]+"$/);
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
  });

  it("answers 304 with no body if the ETag matches (the weak one too)", async () => {
    const etag = (await get()).headers.get("etag")!;
    for (const h of [etag, `W/${etag}`, `"otro", ${etag}`, "*"]) {
      const res = await get({ "if-none-match": h });
      expect(res.status).toBe(304);
      expect(res.headers.get("etag")).toBe(etag);
      expect(await res.text()).toBe("");
    }
  });

  it("if the quote changes, the ETag changes and the full PDF is sent", async () => {
    const etag = (await get()).headers.get("etag")!;
    await getDb().update(quotes).set({ status: "lost" }).where(eq(quotes.id, "pagada"));
    const res = await get({ "if-none-match": etag });
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).not.toBe(etag);
  });

  it("when it expires, a saved copy that still invited to accept it is not reused", async () => {
    await getDb().update(quotes).set({ status: "sent" }).where(eq(quotes.id, "pagada"));
    const etag = (await get()).headers.get("etag")!;
    expect((await get({ "if-none-match": etag })).status).toBe(304);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 400 * 86_400_000 });
    try {
      expect((await get({ "if-none-match": etag })).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("private costs in the API", () => {
  it("GET of the list and of a quote do not carry unitCost", async () => {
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
    expect((await readStored("p-costo"))?.items[0].unitCost).toBe(2100);
  });
});

describe("without a session", () => {
  const noSession = { cookie: "" };

  it("no business route answers", async () => {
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
    expect((await readStored("sent"))?.status).toBe("sent");
  });

  it("a made-up cookie does not work either", async () => {
    const name = account().cookie.split("=")[0];
    const res = await quotesRoute.GET(request("/api/quotes", { cookie: `${name}=inventada.firma` }));
    expect(res.status).toBe(401);
  });

  it("the PDF does open: it is the link the client receives", async () => {
    const res = await pdfRoute.GET(request("/api/quotes/enviada/pdf", noSession), ctxId("sent"));
    expect(res.status).toBe(200);
  });
});

describe("separation between businesses", () => {
  it("another account does not see, change or delete what is not theirs", async () => {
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

    const mine = await readStored("mia");
    expect(mine?.status).toBe("draft");
    expect(mine?.client.name).toBe("Cliente Prueba");
  });
});

describe("DELETE /api/quotes/[id]", () => {
  const erase = (id: string) => quoteRoute.DELETE(request(`/api/quotes/${id}`, { method: "DELETE" }), ctxId(id));

  it("deletes a draft", async () => {
    await save(makeQuote({ id: "b1" }));
    expect((await erase("b1")).status).toBe(200);
    expect(await readStored("b1")).toBeUndefined();
  });

  it("one that was already sent is kept", async () => {
    expect((await erase("sent")).status).toBe(400);
    expect(await readStored("sent")).toBeDefined();
  });

  it("nonexistent id → 404", async () => {
    expect((await erase("no-existe")).status).toBe(404);
  });
});

describe("POST /api/pagar/[id]/aceptar · the client accepts from their link", () => {
  const accept = (id: string) => acceptAsClient(id);

  it("accepts without an account, and repeating it changes nothing", async () => {
    expect((await accept("sent")).status).toBe(200);
    const first = await readStored("sent");
    expect(first?.status).toBe("accepted");
    expect(first?.acceptedByClient).toBe(true);
    expect((await accept("sent")).status).toBe(200);
    expect((await readStored("sent"))?.acceptedAt).toBe(first?.acceptedAt);
  });

  it("the response carries no costs or private data", async () => {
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

  it("lost or expired → not accepted", async () => {
    const { validityDays } = (await businessById(account().businessId))!;
    const oldDate = new Date(Date.now() - (validityDays + 2) * 86_400_000).toISOString();
    await save(makeQuote({ id: "lost", folio: "COT-2026-0401", status: "lost" }));
    await save(makeQuote({ id: "overdue", folio: "COT-2026-0402", status: "sent", createdAt: oldDate }));
    for (const id of ["lost", "overdue"]) {
      expect((await accept(id)).status, id).toBe(400);
      expect((await readStored(id))?.status).not.toBe("accepted");
    }
  });

  it("a draft is not accepted even if the client has the link", async () => {
    await save(makeQuote({ id: "draft", folio: "COT-2026-0403", status: "draft" }));
    expect((await accept("draft")).status).toBe(400);
    expect((await readStored("draft"))?.status).toBe("draft");
  });

  it("if the business changed the quote after the client opened it, it is not taken as accepted", async () => {
    const view = (await getPublicQuote("sent"))!.quote;
    const viewVersion = clientVersion(view);
    // The business raises the quantity while the client has the page open.
    const edited = await editQuote(account().businessId, "sent", { lineItems: [{ lineItem: 0, quantity: view.items[0].quantity + 5 }] }, []);
    expect(edited.ok).toBe(true);
    const res = await acceptAsClient("sent", { version: viewVersion });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Recargue/);
    expect((await readStored("sent"))?.status).toBe("sent");
    // With the new version on screen it is accepted.
    expect((await accept("sent")).status).toBe(200);
  });

  it("without the version the client saw it is not accepted", async () => {
    expect((await acceptAsClient("sent", { version: "" })).status).toBe(409);
    expect((await readStored("sent"))?.status).toBe("sent");
  });

  it("nonexistent id → 404; odd id → 400", async () => {
    expect((await accept("no-existe")).status).toBe(404);
    expect((await accept("../x")).status).toBe(400);
  });
});

describe("a quote at $0.00", () => {
  beforeEach(async () => {
    await save(makeQuote({ id: "cero", items: [], subtotal: 0, iva: 0, total: 0, deposit: 0 }));
  });

  it("is neither sent nor accepted", async () => {
    const res = await patch("cero", { status: "sent" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/\$0\.00/);
    const accepts = await acceptAsClient("cero");
    expect(accepts.status).toBe(400);
    expect((await readStored("cero"))?.status).toBe("draft");
  });

  it("it can be marked as lost", async () => {
    const change = await transitionQuote(account().businessId, "cero", "lost", () => true);
    expect(change.ok).toBe(true);
  });
});
