import { and, eq } from "drizzle-orm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import webpush from "web-push";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as acceptExtraRoute from "@/app/api/pagar/[id]/extras/[extra]/aceptar/route";
import * as pdfRoute from "@/app/api/quotes/[id]/pdf/route";
import PayPage, { generateMetadata } from "@/app/pagar/[id]/page";
import QuoteTicket from "@/components/quote/QuoteTicket";
import { saveSubscription } from "@/lib/notifications-store";
import { getDb } from "@/lib/db/client";
import { quoteExtras } from "@/lib/db/schema";
import { extrasForClient, type ClientExtra } from "@/lib/extras";
import { acceptExtraVerbally, cancelExtra, createExtra, getClientQuote, listExtras, removeExtra } from "@/lib/extras-store";
import { balanceOf, jobTotal, owedNow } from "@/lib/job-progress";
import { previewAccount } from "@/lib/og-account";
import { extraAcceptedEmail } from "@/lib/owner-email";
import { buildQuotePdf } from "@/lib/pdf";
import { changeDeposit, clientVersion, getPublicQuoteOg, listSummaries, transitionQuote, undoLastStep } from "@/lib/quote-store";
import { canTransition } from "@/lib/schemas";
import type { Quote } from "@/lib/types";
import { acceptAsClient, account, BUSINESS, createAccount, ctxId, makeQuote, readStored, request, save, setupDb } from "./helpers";
import { pagesContent } from "./pdf-content";

// Next's `after` only exists inside a real request: here the tasks are collected to wait for them.
const pending: (() => Promise<unknown>)[] = [];
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => void pending.push(task),
}));
const finishPending = async () => void (await Promise.all(pending.splice(0).map((t) => t())));

/** Makes the next read of the client's quote and extras fail. */
const extrasRead = vi.hoisted(() => ({ fails: false }));
vi.mock("@/lib/extras-store", async (original) => {
  const store = await original<typeof import("@/lib/extras-store")>();
  return {
    ...store,
    getClientQuote: async (id: string) => {
      if (!extrasRead.fails) return store.getClientQuote(id);
      extrasRead.fails = false;
      throw new Error("The extras could not be read");
    },
  };
});

setupDb();

const Q = "x-1";
const me = () => account().businessId;
/** The example of the plan: $10,000 with a 10% discount and half of it as deposit. */
const accepted = (over: Partial<Quote> = {}) =>
  makeQuote({ id: Q, status: "accepted", subtotal: 9000, discount: 1000, iva: 1440, total: 10440, deposit: 5220, sentAt: "2026-12-01T10:00:00.000Z", acceptedAt: "2026-12-02T10:00:00.000Z", acceptedByClient: true, ...over });
const finished = () => accepted({ status: "finished", paidAt: "2026-12-03T10:00:00.000Z", finishedAt: "2026-12-10T10:00:00.000Z" });
const create = (id: string, total = 1500, concept = `Trabajo ${id}`, quote = Q) => createExtra(me(), quote, { id, concept, total });

const push = vi.spyOn(webpush, "sendNotification");
const post = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const emails = () => post.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as { to: string[]; subject: string; text: string; html: string });

beforeEach(() => {
  const vapid = webpush.generateVAPIDKeys();
  vi.stubEnv("VAPID_PUBLIC_KEY", vapid.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", vapid.privateKey);
  vi.stubEnv("VAPID_SUBJECT", "mailto:coti@ejemplo.mx");
  vi.stubEnv("SMTP_URL", "");
  vi.stubEnv("RESEND_API_KEY", "re_prueba");
  vi.stubEnv("COTI_CORREO_DE", "Coti <hola@ejemplo.mx>");
  vi.stubEnv("COTI_URL_PUBLICA", "https://coti.ejemplo.mx");
  vi.stubGlobal("fetch", post.mockReset().mockImplementation(async () => new Response("{}")));
  push.mockReset().mockResolvedValue({ statusCode: 201, body: "", headers: {} });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  pending.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** The client taps "Acepto este extra" with that amount on screen. */
async function accept(extra: string, body: unknown = { total: 1500 }, { quote = Q, cookie = "" } = {}) {
  const res = await acceptExtraRoute.POST(
    request(`/api/pagar/${quote}/extras/${extra}/aceptar`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), cookie }),
    { params: Promise.resolve({ id: quote, extra }) }
  );
  return { status: res.status, body: (await res.json()) as { error?: string; status?: string; version?: string; extras?: ClientExtra[] } };
}

/** The text of the client's link, as it comes out of the server. */
async function linkText(id = Q) {
  const html = renderToStaticMarkup(createElement("div", null, await PayPage({ params: Promise.resolve({ id }) })));
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ");
}

async function pdf(id = Q) {
  const res = await pdfRoute.GET(request(`/api/quotes/${id}/pdf`, { cookie: "" }), ctxId(id));
  expect(res.status).toBe(200);
  return (await pagesContent(new Uint8Array(await res.arrayBuffer()))).map((p) => p.text).join("\n");
}

describe("the client accepts an extra from their link", () => {
  beforeEach(async () => void (await save(accepted())));

  it("without an account, and the account ends up as in the plan", async () => {
    await create("a");
    await create("b", 800);
    const r = await accept("a");
    expect(r).toMatchObject({ status: 200, body: { status: "accepted", extras: [{ id: "a", state: "client" }, { id: "b", state: "pending" }] } });
    const q = (await readStored(Q))!;
    expect([jobTotal(q), q.deposit, balanceOf(q)]).toEqual([11940, 5220, 6720]);
    expect(q).toMatchObject({ subtotal: 9000, iva: 1440, total: 10440 });
  });

  it("the answer says which quote it is on: another price since the page was opened changes it, an extra does not", async () => {
    await save(accepted({ id: "x-2", acceptedByClient: undefined }));
    await create("a", 1500, "Muro", "x-2");
    await create("b", 800, "Barda", "x-2");
    const page = async () => (await PayPage({ params: Promise.resolve({ id: "x-2" }) })).props.children[1].props.version as string;
    const seen = await page();
    expect((await accept("a", undefined, { quote: "x-2" })).body.version).toBe(seen);
    expect(await page()).toBe(seen);

    await cancelExtra(me(), "x-2", "a");
    await undoLastStep(me(), "x-2", "accepted");
    await changeDeposit(me(), "x-2", { type: "percent", value: 30 });
    await transitionQuote(me(), "x-2", "accepted", canTransition);
    const r = await accept("b", { total: 800 }, { quote: "x-2" });
    expect(r.status).toBe(200);
    expect(r.body.version).not.toBe(seen);
    expect(r.body.version).toBe(await page());
  });

  it("only with the amount they saw", async () => {
    await create("a");
    for (const body of [{ total: 1499.99 }, { total: 15000 }, { total: "1500" }, {}, null]) expect((await accept("a", body)).status, JSON.stringify(body)).toBe(409);
    expect((await listExtras(me(), Q))[0].clientAcceptedAt).toBeUndefined();
    await finishPending();
    expect(post).not.toHaveBeenCalled();
    expect((await accept("a")).status).toBe(200);
  });

  it("one removed or cancelled with the page open is not accepted, and it asks to load it again", async () => {
    for (const id of ["a", "b"]) await create(id);
    await removeExtra(me(), Q, "a");
    await acceptExtraVerbally(me(), Q, "b");
    await cancelExtra(me(), Q, "b");
    for (const id of ["a", "b"]) {
      const r = await accept(id);
      expect(r.status).toBe(409);
      expect(r.body.error).toMatch(/Recargue la página/);
    }
    expect((await readStored(Q))?.extrasTotal).toBe(0);
    await finishPending();
    expect(post).not.toHaveBeenCalled();
  });

  it("not once the job is paid in full", async () => {
    await create("a");
    for (const to of ["deposit_paid", "finished", "closed"] as const) expect((await transitionQuote(me(), Q, to, canTransition, 5220)).ok, to).toBe(true);
    expect(await accept("a")).toMatchObject({ status: 409, body: { error: expect.stringContaining("ya no se puede aceptar") } });
    expect(await linkText()).not.toContain("Acepto este extra");
  });

  it("with the id of another quote, or of another business, nothing is accepted", async () => {
    await save(accepted({ id: "x-2" }));
    const other = (await createAccount("otro@ejemplo.mx")).businessId;
    await save(accepted({ id: "x-3" }), other);
    await create("a");
    for (const quote of ["x-2", "x-3", "nobody"]) expect((await accept("a", undefined, { quote })).status, quote).toBe(404);
    expect((await accept("zz")).status).toBe(404);
    expect((await accept("../a")).status).toBe(400);
    expect((await listExtras(me(), Q))[0].clientAcceptedAt).toBeUndefined();
  });

  it("rejects a body that is too big or is not JSON", async () => {
    await create("a");
    expect((await accept("a", JSON.stringify({ total: 1500, x: "x".repeat(2000) }))).status).toBe(413);
    expect((await accept("a", "nope")).status).toBe(400);
    expect((await listExtras(me(), Q))[0].clientAcceptedAt).toBeUndefined();
  });

  it("the answer and the page carry only what the client sees", async () => {
    await save(accepted({ id: "x-2", transcript: "nota privada", items: [{ description: "Pintura", quantity: 1, unit: "m²", unitPrice: 95, total: 95, unitCost: 58 }] }));
    await create("a", 1500, "Muro", "x-2");
    await create("gone", 77.77, "Quitado", "x-2");
    await removeExtra(me(), "x-2", "gone");
    const r = await accept("a", undefined, { quote: "x-2" });
    expect(Object.keys(r.body).sort()).toEqual(["extras", "status", "version"]);
    expect(r.body.extras!.map((e) => Object.keys(e).sort())).toEqual([["concept", "date", "id", "number", "state", "total"]]);
    // What the page hands to the browser, not only what it paints.
    const page = JSON.stringify(await PayPage({ params: Promise.resolve({ id: "x-2" }) }));
    expect(page).toContain("Muro");
    expect(page).not.toMatch(/nota privada|unitCost|Quitado|77\.77|createdAt|businessId/);
  });
});

describe("the notice to the owner", () => {
  beforeEach(async () => {
    await save(finished());
    await saveSubscription(me(), { endpoint: "https://fcm.googleapis.com/fcm/send/uno", keys: { p256dh: webpush.generateVAPIDKeys().publicKey, auth: Buffer.alloc(16, 7).toString("base64url") } });
    await create("a", 1500, "Muro del patio");
  });

  it("one push and one email, after answering, even with several taps", async () => {
    const all = await Promise.all([accept("a"), accept("a"), accept("a")]);
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(post).not.toHaveBeenCalled();
    await finishPending();
    await accept("a");
    await finishPending();
    expect(emails().map((m) => m.to)).toEqual([[account().email]]);
    expect(emails()[0].subject).toMatch(/^Cliente Prueba aceptó un extra · /);
    for (const text of ["Muro del patio", "$1,500.00", "$6,720.00", `https://coti.ejemplo.mx/cotizacion/${Q}`]) expect(emails()[0].text).toContain(text);
    expect(push).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(push.mock.calls[0][1]))).toMatchObject({
      title: "Cliente Prueba aceptó un extra",
      body: expect.stringContaining("Muro del patio · $1,500.00 · Saldo $6,720.00"),
      url: `/cotizacion/${Q}`,
      tag: `extra-${Q}-a`,
    });
  });

  it("another one for another extra, and also when the owner had marked it in person", async () => {
    await create("b", 800);
    await acceptExtraVerbally(me(), Q, "b");
    await accept("a");
    await accept("b", { total: 800 });
    await finishPending();
    expect(emails()).toHaveLength(2);
    expect(push).toHaveBeenCalledTimes(2);
  });

  it("none when the owner tries their own link, with their session or from 'Vista del cliente'", async () => {
    await create("b");
    expect((await accept("a", undefined, { cookie: account().cookie })).status).toBe(200);
    expect((await accept("b", { total: 1500, ownerPreview: true })).status).toBe(200);
    await finishPending();
    expect(post).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("the email escapes the concept", () => {
    const m = extraAcceptedEmail(finished(), { concept: 'Muro <img src=x onerror="a">\r\nBcc: x@y.mx', total: 1 }, "");
    expect(m.html).not.toContain("<img");
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
});

describe("the same balance everywhere", () => {
  it("'Por cobrar', the link and the PDF count the accepted extra and not the pending one", async () => {
    await save(finished());
    await create("a");
    await create("b", 800);
    expect(await linkText()).toContain("Saldo por pagar $5,220.00");
    await accept("a");

    expect((await listSummaries(me())).map(owedNow)).toEqual([6720]);
    const link = await linkText();
    expect(link).toContain("Saldo por pagar $6,720.00 de un total de $11,940.00");
    expect(link).toContain("Cotización original $10,440.00 Extras aceptados $1,500.00 Total con extras $11,940.00");
    const paper = await pdf();
    for (const text of ["$10,440.00", "$1,500.00", "$11,940.00", "$5,220.00", "$6,720.00"]) expect(paper).toContain(text);
    expect(paper).not.toContain("$800.00");
  });

  it("with the deposit still to pay, 'Por cobrar' is the deposit: the extra goes to the balance", async () => {
    await save(accepted());
    await create("a");
    await accept("a");
    expect((await listSummaries(me())).map(owedNow)).toEqual([5220]);
    expect(await linkText()).toContain("de un total de $11,940.00 · Saldo al terminar el trabajo: $6,720.00");
  });

  it("the sum of the quote is the one of the extras that are listed", async () => {
    await save(finished());
    await create("a");
    await accept("a");
    const found = (await getClientQuote(Q))!;
    expect(found.quote.extrasTotal).toBe(1500);
    expect(await getClientQuote("nobody")).toBeUndefined();
  });
});

describe("next to the total with extras", () => {
  const ticket = (quote: Quote) =>
    renderToStaticMarkup(createElement(QuoteTicket, { quote, business: BUSINESS, validityDays: 15, toConfirm: [] })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  beforeEach(async () => {
    await save(accepted());
    await create("a");
  });

  it("the deposit does not say a percentage that is not of that total", async () => {
    expect(await linkText()).toContain("Anticipo del 50% para apartar la fecha $5,220.00 de un total de $10,440.00");
    expect(ticket((await readStored(Q))!)).toContain("Anticipo del 50% · $5,220.00");
    expect(await pdf()).toContain("ANTICIPO PARA ARRANCAR \xb7 50%");
    await accept("a");
    expect(await linkText()).toContain("Anticipo para apartar la fecha $5,220.00 de un total de $11,940.00");
    expect(ticket((await readStored(Q))!)).toContain("Anticipo · $5,220.00");
    const paper = await pdf();
    expect(paper).toContain("ANTICIPO PARA ARRANCAR");
    expect(paper).not.toContain("50%\n");
  });

  it("the copy of the contractor adds up: original, extras, total and balance", async () => {
    expect(ticket((await readStored(Q))!)).not.toMatch(/extra/i);
    await accept("a");
    const text = ticket((await readStored(Q))!);
    expect(text).toContain("Total $10,440.00 Extras aceptados $1,500.00 Total con extras $11,940.00");
    expect(text).toContain("Saldo al terminar el trabajo · $6,720.00");
  });

  it("the preview of the link says the total with extras and its balance", async () => {
    const meta = async () => (await generateMetadata({ params: Promise.resolve({ id: Q }) })).description;
    expect(await meta()).toBe("Total $10,440.00 con IVA. Ábrala para ver los conceptos y aceptarla.");
    const image = async () => Object.values(previewAccount((await getPublicQuoteOg(Q))!, { label: "Su cotización con IVA", deposit: "Anticipo para apartar la fecha" }));
    expect(await image()).toEqual(["Su cotización con IVA", "$10,440.00", "Anticipo para apartar la fecha", "$5,220.00"]);
    await accept("a");
    expect(await meta()).toBe("Total con extras $11,940.00 con IVA. Ábrala para ver su cuenta.");
    expect(await image()).toEqual(["Total con extras, con IVA", "$11,940.00", "Saldo después del anticipo", "$6,720.00"]);
  });
});

describe("what the link says of each extra", () => {
  it("pending: the amount and how the account ends up", async () => {
    await save(accepted());
    await create("a", 1500, "Muro del patio");
    const text = await linkText();
    expect(text).toContain("Extra 1 por aceptar Muro del patio $1,500.00 con IVA");
    expect(text).toContain("Ya aceptado $10,440.00 Este extra +$1,500.00 Anticipo −$5,220.00 Saldo nuevo $6,720.00");
    expect(text.indexOf("Muro del patio")).toBeLessThan(text.indexOf("Anticipo del 50%"));
    expect(text).not.toContain("No acepto");
  });

  it("marked by the owner: never as accepted by the client, who can still accept it", async () => {
    await save(accepted());
    await create("a");
    await acceptExtraVerbally(me(), Q, "a");
    const before = await linkText();
    expect(before).toContain(`Aceptado de palabra, lo marcó ${BUSINESS.name} el `);
    expect(before).toContain("Acepto este extra");
    expect(before).not.toContain("Usted aceptó este extra");
    await accept("a");
    const after = await linkText();
    expect(after).toMatch(/Usted aceptó este extra el \d+ de \w+ de \d{4}/);
    expect(after).not.toMatch(/de palabra|Acepto este extra/);
  });

  it("cancelled is seen with its date and not counted; removed is not seen", async () => {
    await save(accepted());
    await create("a", 1500, "Muro");
    await create("b", 800, "Quitado");
    await acceptExtraVerbally(me(), Q, "a");
    await cancelExtra(me(), Q, "a");
    await removeExtra(me(), Q, "b");
    const text = await linkText();
    expect(text).toMatch(/1\. Muro Cancelado el \d+ de \w+ de \d{4}/);
    expect(text).not.toMatch(/Quitado|Total con extras|Acepto este extra/);
    expect(text).toContain("de un total de $10,440.00");
  });

  it("without extras it does not mention them", async () => {
    for (const status of ["sent", "accepted", "deposit_paid", "finished", "closed"] as const) {
      await save(accepted({ id: `s-${status}`, status }));
      expect(await linkText(`s-${status}`), status).not.toMatch(/extra/i);
      expect(await pdf(`s-${status}`), status).not.toMatch(/extra/i);
    }
  });
});

describe("the PDF", () => {
  it("lists the accepted ones with who said so and leaves the original totals", async () => {
    await save(finished());
    for (const id of ["a", "b", "c", "d"]) await create(id, 100, `Trabajo ${id}`);
    await accept("a", { total: 100 });
    await acceptExtraVerbally(me(), Q, "b");
    await acceptExtraVerbally(me(), Q, "c");
    await cancelExtra(me(), Q, "c");
    const text = await pdf();
    expect(text).toContain("EXTRAS ACEPTADOS");
    expect(text).toMatch(/Extra 1\. Trabajo a\nLo acept\xf3 el cliente el \d+ de \w+ de \d{4}\n\$100\.00/);
    expect(text).toMatch(/Extra 2\. Trabajo b\nAceptado de palabra el \d+ de \w+ de \d{4}, lo marc\xf3 Impermeabilizaciones Valenzuela\n\$100\.00/);
    expect(text).not.toMatch(/Trabajo [cd]/);
    expect(text).toContain("Diez mil cuatrocientos cuarenta pesos 00/100 M.N.");
    expect(text).toMatch(/Total con extras\n\$10,640\.00/);
    expect(text).toMatch(/Saldo por pagar\n\$5,420\.00/);
  });

  it("does not print a balance with extras that are not listed", async () => {
    await expect(buildQuotePdf(accepted({ extrasTotal: 1500 }), { business: BUSINESS })).rejects.toThrow(/do not add up/);
  });

  it("many long extras go on to other pages, inside the sheet and with their title", async () => {
    await save(accepted());
    await getDb()
      .insert(quoteExtras)
      .values(
        Array.from({ length: 50 }, (_, i) => ({ quoteId: Q, id: `n${i}`, businessId: me(), number: i + 1, concept: "Muro con acabado fino ".repeat(5).trim(), base: 1, iva: 0, total: 1, createdAt: new Date(), clientAcceptedAt: new Date() }))
      );
    const found = (await getClientQuote(Q))!;
    const pages = await pagesContent(await buildQuotePdf(found.quote, { business: BUSINESS, extras: found.extras }));
    expect(pages.length).toBeGreaterThan(2);
    const all = pages.map((p) => p.text).join("\n");
    for (let n = 1; n <= 50; n++) expect(all).toContain(`Extra ${n}. `);
    expect(all).toContain("$10,490.00");
    for (const p of pages) {
      if (/Extra \d+\. /.test(p.text)) expect(p.text).toMatch(/EXTRAS ACEPTADOS/);
      for (const { y } of p.positions) expect(y).toBeGreaterThanOrEqual(30);
    }
  });
});

describe("the client accepts the quote after the owner marked it", () => {
  it("the answer brings the extra that waits, which their page does not show", async () => {
    await save(accepted({ status: "sent", acceptedAt: undefined, acceptedByClient: undefined, createdAt: new Date().toISOString() }));
    const seen = clientVersion((await readStored(Q))!);
    await transitionQuote(me(), Q, "accepted", canTransition);
    await create("a", 1500, "Muro");
    const body = await (await acceptAsClient(Q, { version: seen })).json();
    expect(body).toMatchObject({ status: "accepted", version: seen, extras: [{ id: "a", state: "pending", total: 1500 }] });
  });

  it("with an extra added since, it is still recorded as theirs", async () => {
    await save(accepted({ status: "sent", acceptedAt: undefined, acceptedByClient: undefined, createdAt: new Date().toISOString() }));
    const seen = clientVersion((await readStored(Q))!);
    await transitionQuote(me(), Q, "accepted", canTransition);
    await create("a");
    await acceptExtraVerbally(me(), Q, "a");
    const res = await acceptAsClient(Q, { version: seen });
    const now = (await readStored(Q))!;
    expect(now).toMatchObject({ status: "accepted", acceptedByClient: true, extrasTotal: 1500 });
    // Their page does not show the extra: another version makes it load again.
    expect((await res.json()).version).toBe(clientVersion(now));
    expect(clientVersion(now)).not.toBe(seen);
  });
});

it("a removed extra never reaches the client", async () => {
  await save(accepted());
  await create("a");
  await getDb().update(quoteExtras).set({ cancelledAt: new Date() }).where(and(eq(quoteExtras.quoteId, Q), eq(quoteExtras.id, "a")));
  const rows = await getDb().select().from(quoteExtras);
  expect(extrasForClient(rows.map((r) => ({ id: r.id, number: r.number, concept: r.concept, base: r.base, iva: r.iva, total: r.total, createdAt: r.createdAt.toISOString(), cancelledAt: r.cancelledAt!.toISOString() })))).toEqual([]);
});

it("a saved acceptance is not told as failed when the extras cannot be read", async () => {
  await save(accepted({ status: "sent", acceptedAt: undefined, acceptedByClient: false }));
  extrasRead.fails = true;
  const res = await acceptAsClient(Q);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ status: "accepted", extras: null });
  expect((await readStored(Q))!.status).toBe("accepted");
});
