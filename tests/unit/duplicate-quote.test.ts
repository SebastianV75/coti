import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as duplicateRoute from "@/app/api/quotes/[id]/duplicate/route";
import { CATALOG } from "@/lib/catalog";
import { updateConcept } from "@/lib/catalog-store";
import { MAX_NAME_CHARS } from "@/lib/client-details";
import { applyDetails } from "@/lib/edit-details";
import { isAboutConcept, priceConcepts } from "@/lib/pricing";
import { duplicateQuote, isCopy, withoutCurrentPrice } from "@/lib/duplicate-quote";
import { completeClientDetails, getQuote, insertQuote, listPreviousClients, listSummaries } from "@/lib/quote-store";
import { MAX_SUGGESTIONS, previousClients, suggestClients } from "@/lib/previous-clients";
import { account, createAccount, makeQuote, request, setupDb } from "./helpers";

setupDb();

const me = () => account().businessId;
const NOW = new Date("2026-12-22T18:00:00.000Z");
const QUANTITY = 'Falta la cantidad de "Sellador" (m²): medir en la visita.';
const paint = CATALOG.find((c) => c.unit === "m²")!;

/** An accepted, visited and paid quote: everything the copy must not carry over. */
const original = (over: Record<string, unknown> = {}) =>
  makeQuote({
    id: randomUUID(),
    status: "deposit_paid",
    createdAt: "2026-03-01T00:00:00.000Z",
    sentAt: "2026-03-01T10:00:00.000Z",
    acceptedAt: "2026-03-02T10:00:00.000Z",
    acceptedByClient: true,
    paidAt: "2026-03-03T10:00:00.000Z",
    terms: { validityDays: 15, paymentTerms: "x", warranty: "y" },
    job: { trade: "pintura", description: "Pintura interior", areaM2: 40, notes: "Dos manos", timing: "El lunes" },
    items: [{ description: paint.concept, quantity: 40, unit: paint.unit, unitPrice: 1, total: 40, unitCost: 0.5, calculation: "8 × 5 = 40 m²", source: "photo" }],
    depositRule: { type: "percent", value: 30 },
    transcript: "Para Cliente Prueba",
    message: "Hola Cliente",
    missing: ["Falta el nombre del cliente.", 'La nota menciona precios o pide cambiarlos ("a $5").', "La nota pide cambiar precios: cobrar a $300 el metro", "Confirmar con la señora Laura el color.", QUANTITY],
    photos: 3,
    ...over,
  });

describe("duplicateQuote", () => {
  it("every pending item that pricing writes about a concept goes to the copy", () => {
    const c = (id: string, over: object) => ({ id, concept: "", quantity: 1, unit: "m²", ...over });
    const { missing } = priceConcepts(
      [
        c("fuera_de_catalogo", { description: "Barandal" }),
        c(paint.id, { quantity: null }),
        c(paint.id, { unit: "pieza" }),
        c(paint.id, { quantity: 9_999_999 }),
        c(paint.id, { source: "estimate" }),
      ] as never,
      { catalog: [paint] }
    );
    expect(missing).toHaveLength(5);
    expect(missing.filter(isAboutConcept)).toEqual(missing);
  });

  it("is a new draft with today's prices and without the previous client", () => {
    const o = original();
    const copy = duplicateQuote(o, { id: "nueva", catalog: [{ ...paint, price: 100, cost: 60 }], now: NOW });
    expect(copy).toEqual({
      id: "nueva",
      createdAt: NOW.toISOString(),
      status: "draft",
      client: { name: "", phone: "", address: "" },
      job: { trade: "pintura", description: "Pintura interior", areaM2: 40, notes: "Dos manos", timing: "" },
      items: [{ description: paint.concept, quantity: 40, unit: paint.unit, unitPrice: 100, total: 4000, unitCost: 60 }],
      subtotal: 4000,
      iva: 640,
      total: 4640,
      deposit: 1392,
      depositRule: { type: "percent", value: 30 },
      transcript: "",
      message: expect.stringMatching(/^Hola, .*pintura interior/),
      steps: [expect.objectContaining({ label: `Copié la ${o.folio}` })],
      missing: [QUANTITY],
      followUpAt: "2026-12-25T18:00:00.000Z",
      photos: 0,
      origin: "manual",
    });
    expect(isCopy(copy)).toBe(true);
    expect(isCopy(o)).toBe(false);
    // Naming the client in the editor also reaches the greeting.
    expect(applyDetails(copy as never, { client: { name: "Laura Mendoza" } }).message).toMatch(/^Hola Laura,/);
  });

  it("what is no longer in Mis precios keeps its price and is reported; the same name in another unit is not the same", () => {
    const o = original();
    for (const catalog of [[], [{ ...paint, unit: "pieza", price: 999 }]]) {
      const copy = duplicateQuote(o, { id: "nueva", catalog });
      expect(copy.items).toEqual([{ description: paint.concept, quantity: 40, unit: paint.unit, unitPrice: 1, total: 40, unitCost: 0.5 }]);
      expect(withoutCurrentPrice(copy.items, catalog)).toEqual([paint.concept]);
    }
    // Adding the concept again, at another price, does not change the line item: it is still reported.
    expect(withoutCurrentPrice(o.items, [{ ...paint, price: 1 }])).toEqual([]);
    expect(withoutCurrentPrice(o.items, [{ ...paint, price: 2 }])).toEqual([paint.concept]);
  });

  it("finds the concept even if its accents or capitals were corrected, and an exact match goes first", () => {
    const o = original({ items: [{ description: "Pintura vinilica", quantity: 2, unit: "m²", unitPrice: 1, total: 2 }] });
    const fixed = { ...paint, id: "b", concept: "Pintura Vinílica", price: 7 };
    expect(duplicateQuote(o, { id: "n", catalog: [fixed] }).items[0]).toMatchObject({ description: "Pintura Vinílica", unitPrice: 7, total: 14 });
    const exact = { ...paint, id: "c", concept: "Pintura vinilica", price: 9 };
    expect(duplicateQuote(o, { id: "n", catalog: [fixed, exact] }).items[0].unitPrice).toBe(9);
  });

  it("the same name in two categories: it is not known which one it was, so the price stays and is checked", () => {
    const o = original();
    const other = { ...paint, id: "b", category: "Otra" };
    const at = (a: number, b: number) => [{ ...paint, price: a }, { ...other, price: b }];
    expect(duplicateQuote(o, { id: "n", catalog: at(5, 9) }).items[0]).toMatchObject({ unitPrice: 1, unitCost: 0.5 });
    expect(withoutCurrentPrice(o.items, at(5, 9))).toEqual([paint.concept]);
    expect(withoutCurrentPrice(o.items, at(5, 1))).toEqual([]);
    expect(duplicateQuote(o, { id: "n", catalog: at(5, 5) }).items[0].unitPrice).toBe(5);
  });

  it("a fixed deposit never exceeds the new total", () => {
    const o = original({ depositRule: { type: "amount", value: 5000 } });
    expect(duplicateQuote(o, { id: "n", catalog: [{ ...paint, price: 10 }] })).toMatchObject({ total: 464, deposit: 464 });
  });
});

describe("POST /api/quotes/[id]/duplicate", () => {
  const post = (id: string, { key, cookie }: { key?: string; cookie?: string } = {}) =>
    duplicateRoute.POST(
      request(`/api/quotes/${id}/duplicate`, {
        method: "POST",
        headers: key ? { "Idempotency-Key": key } : {},
        ...(cookie ? { cookie } : {}),
      }),
      { params: Promise.resolve({ id }) }
    );

  it("saves the copy with the next folio and leaves the original as it was", async () => {
    const before = await insertQuote(me(), original());
    await updateConcept(me(), paint.id, { concept: paint.concept, unit: "m²", category: paint.category, price: 321 });

    const res = await post(before.id);
    expect(res.status).toBe(200);
    const { quote } = await res.json();
    expect(quote).toMatchObject({ status: "draft", client: { name: "", phone: "", address: "" } });
    expect(quote.items).toEqual([expect.objectContaining({ unitPrice: 321, total: 12840 })]);
    expect(quote.folio).not.toBe(before.folio);
    expect("unitCost" in quote.items[0]).toBe(false);
    expect(await getQuote(me(), before.id)).toEqual(before);
    expect(await listSummaries(me())).toHaveLength(2);
  });

  it("a retry, or two taps at once, make a single copy", async () => {
    const o = await insertQuote(me(), original());
    const key = randomUUID();
    const answers = await Promise.all([post(o.id, { key }), post(o.id, { key })]);
    answers.push(await post(o.id, { key }));
    const ids = await Promise.all(answers.map(async (r) => (await r.json()).quote.id));
    expect(new Set(ids)).toEqual(new Set([key]));
    expect(await listSummaries(me())).toHaveLength(2);
  });

  it("another business's quote does not exist, and without a session nothing is made", async () => {
    const o = await insertQuote(me(), original());
    const other = await createAccount("otro@ejemplo.mx");
    expect((await post(o.id, { cookie: other.cookie })).status).toBe(404);
    expect((await post(o.id, { cookie: "nada=1" })).status).toBe(401);
    expect((await post("no-existe")).status).toBe(404);
    expect(await listSummaries(other.businessId)).toHaveLength(0);
    expect(await listSummaries(me())).toHaveLength(1);
  });
});

describe("previous clients", () => {
  const client = (name: string, phone = "", address = "") => ({ name, phone, address });

  it("one per phone, with the latest name and the latest address there is", () => {
    expect(
      previousClients([
        client("Laura Mendoza", "523312345678"),
        client("  Mario   Pérez", "33 8765 4321", "Calle 2"),
        client("Laura Mendosa", "33 1234 5678", "Calle 1"),
        client("Laura M", "5213312345678", "Calle vieja"),
        client("", "3311112222"),
        client("Sin datos"),
        client("Solo dirección", "123", "Calle 3"),
      ])
    ).toEqual([
      client("Laura Mendoza", "523312345678", "Calle 1"),
      client("Mario Pérez", "523387654321", "Calle 2"),
      client("Solo dirección", "", "Calle 3"),
    ]);
    // Every suggestion has to be one the forms can save.
    expect(previousClients([client("a".repeat(120), "3312345678")])[0].name).toHaveLength(MAX_NAME_CHARS);
  });

  it("suggests by name without accents or by phone, and only a few", () => {
    const all = [client("Mario Pérez", "523387654321"), client("Laura Mendoza", "523312345678")];
    expect(suggestClients(all, "perez")).toEqual([all[0]]);
    expect(suggestClients(all, "33 1234")).toEqual([all[1]]);
    expect(suggestClients(all, "")).toEqual(all);
    expect(suggestClients(all, "Roberto")).toEqual([]);
    expect(suggestClients(Array.from({ length: 9 }, (_, i) => client(`Ana ${i}`, "", "x")), "ana")).toHaveLength(MAX_SUGGESTIONS);
  });

  it("a business never gets another one's clients", async () => {
    const other = await createAccount("otro@ejemplo.mx");
    await insertQuote(me(), makeQuote({ id: randomUUID(), client: client("Mío", "523311111111", "Mi calle") }));
    await insertQuote(other.businessId, makeQuote({ id: randomUUID(), client: client("Ajeno", "523322222222", "Su calle") }));
    // The same person hired both: each business only knows what it wrote.
    await insertQuote(other.businessId, makeQuote({ id: randomUUID(), client: client("Mío", "523311111111", "Dirección que solo sabe el otro") }));
    expect(await listPreviousClients(me())).toEqual([client("Mío", "523311111111", "Mi calle")]);
    expect((await listPreviousClients(other.businessId)).map((c) => c.name).sort()).toEqual(["Ajeno", "Mío"]);
    expect(await listPreviousClients(randomUUID())).toEqual([]);
  });
});

describe("completing the client of a copy", () => {
  it("saves the address and greets by name; a message written by the AI stays", async () => {
    const copy = await insertQuote(me(), duplicateQuote(original(), { id: randomUUID(), catalog: [paint] }));
    const done = await completeClientDetails(me(), copy.id, { name: "Laura Mendoza", phone: "523312345678", address: "Calle 1" });
    expect(done).toMatchObject({ ok: true, quote: { client: { name: "Laura Mendoza", address: "Calle 1" }, message: expect.stringMatching(/^Hola Laura, /) } });

    // An address that is already there stays, for example the one corrected in the editor.
    expect(await completeClientDetails(me(), copy.id, { phone: "523312345678", address: "Otra 2" })).toMatchObject({ quote: { client: { address: "Calle 1" } } });

    const ai = await insertQuote(me(), makeQuote({ id: randomUUID(), client: client(""), message: "Buenas tardes, aquí va." }));
    expect(await completeClientDetails(me(), ai.id, { name: "Laura" })).toMatchObject({ quote: { message: "Buenas tardes, aquí va." } });
  });
  const client = (name: string) => ({ name, phone: "", address: "" });
});
