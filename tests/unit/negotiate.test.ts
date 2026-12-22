import { beforeEach, describe, expect, it, vi } from "vitest";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { eq } from "drizzle-orm";
import { listCatalog } from "@/lib/catalog-store";
import { getDb } from "@/lib/db/client";
import { quotes } from "@/lib/db/schema";
import { duplicateQuote, leftOutOfCopy } from "@/lib/duplicate-quote";
import { savings } from "@/lib/discount";
import { MAX_LINE_ITEMS } from "@/lib/schemas";
import { changeDeposit, clientVersion, getPublicQuote, priceVersion } from "@/lib/quote-store";
import type { LineItem, Quote } from "@/lib/types";
import { acceptAsClient, account, createAccount, ctxId, makeQuote, readStored, request, save, setupDb } from "./helpers";

setupDb();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));

const items: LineItem[] = [
  { description: "Sellado de grietas y fisuras", quantity: 10, unit: "ml", unitPrice: 180, total: 1800, unitCost: 80, calculation: "2 × 5 = 10 ml", source: "note" },
  { description: "Impermeabilizante", quantity: 50, unit: "m²", unitPrice: 250, total: 12500 },
];
const base = (over: Partial<Quote> = {}) => makeQuote({ id: "n-1", items, subtotal: 14300, iva: 2288, total: 16588, deposit: 8294, ...over });

async function patch(body: unknown, { id = "n-1", cookie }: { id?: string; cookie?: string } = {}) {
  const res = await quoteRoute.PATCH(
    request(`/api/quotes/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cookie }),
    ctxId(id)
  );
  return { status: res.status, body: await res.json() };
}

describe("negotiating on site", () => {
  it("lowers a price, adds a free-form concept and leaves it at $15,000", async () => {
    await save(base());
    const r = await patch({
      lineItems: [
        { lineItem: 0, quantity: 10, unitPrice: 150 },
        { lineItem: 1, quantity: 50 },
        { custom: { concept: "Retirar tinaco viejo", unit: "servicio" }, quantity: 1, unitPrice: 800 },
      ],
      discount: { type: "total", value: 15000 },
    });
    expect(r.status).toBe(200);
    const q = (await readStored("n-1"))!;
    // 1,500 + 12,500 + 800 = 14,800; 15,000 with IVA is 12,931.03 before it.
    expect(q).toMatchObject({ subtotal: 14800, discount: 1868.97, iva: 2068.97, total: 15000, deposit: 7500 });
    expect(q.items[0]).toEqual({ ...items[0], unitPrice: 150, total: 1500 });
    expect(q.items[2]).toEqual({ description: "Retirar tinaco viejo", quantity: 1, unit: "servicio", unitPrice: 800, total: 800 });
    expect(JSON.stringify(r.body)).not.toContain("unitCost");
    // "Mis precios" did not change.
    const catalog = await listCatalog(account().businessId);
    expect(catalog.find((c) => c.id === "imp-grietas")?.price).toBe(180);
    expect(catalog.some((c) => c.concept === "Retirar tinaco viejo")).toBe(false);
  });

  it("saves the free-form concept in Mis precios only when asked, and a repeated one does not stop the quote", async () => {
    await save(base());
    const add = (concept: string, extra: object = {}) => ({ custom: { concept, unit: "servicio", save: true }, quantity: 1, unitPrice: 800, ...extra });
    const r = await patch({ lineItems: [{ lineItem: 1, quantity: 50 }, add("Retirar tinaco viejo")] });
    expect(r.body.concepts).toEqual({ saved: 1, skipped: [] });
    const saved = (await listCatalog(account().businessId)).find((c) => c.concept === "Retirar tinaco viejo");
    expect(saved).toMatchObject({ unit: "servicio", price: 800 });

    const again = await patch({ lineItems: [{ lineItem: 0, quantity: 50 }, add("retirar TINACO viejo", { unitPrice: 5 })] });
    expect(again.status).toBe(200);
    expect(again.body.concepts).toMatchObject({ saved: 0, skipped: [{ concept: "retirar TINACO viejo" }] });
    expect((await listCatalog(account().businessId)).find((c) => c.id === saved!.id)?.price).toBe(800);
  });

  it("accepts the most line items with long names", async () => {
    await save(base());
    const name = (i: number) => `${i} ${"ñandú ".repeat(19)}`.slice(0, 118);
    const r = await patch({ lineItems: Array.from({ length: MAX_LINE_ITEMS }, (_, i) => ({ custom: { concept: name(i), unit: "pieza", save: false }, quantity: 1.25, unitPrice: 100.55 })) });
    expect(r.status).toBe(200);
  });

  it("rejects bad free-form concepts and discounts without changing anything", async () => {
    await save(base());
    const custom = { concept: "Flete", unit: "viaje" };
    const bad: [object, RegExp][] = [
      [{ lineItems: [{ custom, quantity: 1 }] }, /Ponle precio/],
      [{ lineItems: [{ custom: { ...custom, unit: "brinco" }, quantity: 1, unitPrice: 5 }] }, /Unidad no reconocida/],
      [{ lineItems: [{ custom: { ...custom, concept: " " }, quantity: 1, unitPrice: 5 }] }, /Escribe el concepto/],
      [{ lineItems: [{ custom: { ...custom, cost: 1 }, quantity: 1, unitPrice: 5 }] }, /solo su nombre/],
      [{ lineItems: [{ custom, quantity: 101, unitPrice: 5 }] }, /no puede pasar de 100/],
      [{ lineItems: [{ lineItem: 1, quantity: 1 }, { custom: { ...custom, concept: "Impermeabilizante" }, quantity: 1, unitPrice: 5 }] }, /ya está en la cotización/],
      [{ discount: { type: "total", value: 20000 } }, /sube el precio de una partida/],
      [{ discount: { type: "total", value: 0 } }, /mayor que cero/],
      [{ discount: { type: "percent", value: 100 } }, /no puede pasar de 99%/],
      [{ discount: { type: "amount", value: 16588 } }, /menor que el total/],
    ];
    for (const [body, message] of bad) {
      const r = await patch(body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.body.error).toMatch(message);
    }
    expect(await readStored("n-1")).toMatchObject({ total: 16588, items });
  });

  it("puts the discount on and takes it off, with the deposit", async () => {
    await save(base());
    expect((await patch({ discount: { type: "percent", value: 10 } })).body.quote).toMatchObject({ discount: 1430, total: 14929.2, deposit: 7464.6 });
    // The percentage follows the line items.
    expect((await patch({ lineItems: [{ lineItem: 1, quantity: 50 }] })).body.quote).toMatchObject({ discount: 1250, total: 13050 });
    const r = await patch({ discount: null });
    expect(r.body.quote).toMatchObject({ subtotal: 12500, total: 14500, deposit: 7250 });
    expect(r.body.quote).not.toHaveProperty("discountRule");
  });

  it("an agreed total does not survive a change of line items that does not repeat it", async () => {
    await save(base());
    await patch({ discount: { type: "total", value: 15000 } });
    const r = await patch({ lineItems: [{ lineItem: 0, quantity: 10 }, { lineItem: 1, quantity: 50 }, { conceptId: "imp-limpieza", quantity: 10 }] });
    expect(r.body.quote.total).toBeGreaterThan(16588);
    expect(r.body.quote).not.toHaveProperty("discount");
  });

  it("the details alone and the deposit keep the discount", async () => {
    await save(base());
    await patch({ discount: { type: "total", value: 15000 } });
    await patch({ details: { job: { notes: "Llevar escalera" } } });
    const r = await changeDeposit(account().businessId, "n-1", { type: "percent", value: 30 });
    expect(r).toMatchObject({ ok: true, quote: { total: 15000, deposit: 4500, discountRule: { type: "total", value: 15000 } } });
    await expect(changeDeposit(account().businessId, "n-1", { type: "amount", value: 15001 })).rejects.toThrow(/no puede pasar del total/);
  });

  it("does not put a price on other line items than the ones on screen", async () => {
    await save(base());
    const version = priceVersion(base());
    expect((await patch({ lineItems: [{ lineItem: 1, quantity: 50 }], version })).status).toBe(200);
    // Another tab still has the two line items: position 0 is now a different concept.
    const late = await patch({ lineItems: [{ lineItem: 0, quantity: 10, unitPrice: 1 }], version });
    expect(late.status).toBe(409);
    expect(late.body.error).toMatch(/Recarga/);
    expect((await readStored("n-1"))?.items).toEqual([items[1]]);
  });

  it("keeps the agreed total when the line items arrive as they were, and drops it when one changes", async () => {
    await save(base());
    await patch({ discount: { type: "total", value: 15000 } });
    await patch({ lineItems: [{ lineItem: 0, quantity: 10, unitPrice: 180 }, { lineItem: 1, quantity: 50 }] });
    expect(await readStored("n-1")).toMatchObject({ total: 15000, discountRule: { type: "total", value: 15000 } });
    await patch({ lineItems: [{ lineItem: 0, quantity: 11 }, { lineItem: 1, quantity: 50 }] });
    expect((await readStored("n-1"))?.discountRule).toBeUndefined();
  });

  it("removes in the same save a discount that no longer fits", async () => {
    await save(base());
    await patch({ discount: { type: "amount", value: 5000 } });
    const lineItems = [{ lineItem: 0, quantity: 10 }];
    expect((await patch({ lineItems })).status).toBe(400);
    expect((await patch({ lineItems, discount: null })).status).toBe(200);
    expect(await readStored("n-1")).toMatchObject({ subtotal: 1800, total: 2088 });
  });

  it("ignores a discount the previous version of the app left behind", async () => {
    await save(base());
    await patch({ discount: { type: "total", value: 15000 } });
    // During a deploy: new totals, written without knowing about the discount.
    await getDb().update(quotes).set({ subtotal: 16100, iva: 2576, total: 18676 }).where(eq(quotes.id, "n-1"));
    const q = (await readStored("n-1"))!;
    expect(q).toMatchObject({ subtotal: 16100, iva: 2576, total: 18676 });
    expect(q).not.toHaveProperty("discount");
  });

  it("does not send a quote whose concepts add up to $0.00", async () => {
    await save(base());
    await patch({ lineItems: [{ custom: { concept: "Ajuste", unit: "m²" }, quantity: 0.01, unitPrice: 0.4 }] });
    expect((await patch({ status: "sent" })).status).toBe(400);
  });

  it("another business can neither read nor change it", async () => {
    await save(base());
    const other = await createAccount("otro@ejemplo.mx");
    expect((await patch({ discount: { type: "total", value: 1 } }, { cookie: other.cookie })).status).toBe(404);
    const r = await patch({ lineItems: [{ custom: { concept: "Flete", unit: "viaje", save: true }, quantity: 1, unitPrice: 5 }] }, { cookie: other.cookie });
    expect(r.status).toBe(404);
    expect((await listCatalog(other.businessId)).some((c) => c.concept === "Flete")).toBe(false);
    expect((await readStored("n-1"))?.total).toBe(16588);
  });

  it("once sent, the client can only accept the new figure; once accepted, it does not move", async () => {
    await save(base({ status: "sent", sentAt: new Date().toISOString() }));
    const before = clientVersion((await getPublicQuote("n-1"))!.quote);
    await patch({ discount: { type: "total", value: 15000 } });
    expect((await acceptAsClient("n-1", { version: before })).status).toBe(409);
    expect((await acceptAsClient("n-1")).status).toBe(200);
    for (const status of ["accepted", "deposit_paid"]) {
      expect((await patch({ status })).status).toBe(200);
      for (const body of [{ discount: null }, { lineItems: [{ lineItem: 0, quantity: 10, unitPrice: 1 }] }]) {
        expect((await patch(body)).status).toBe(400);
      }
      expect(await readStored("n-1")).toMatchObject({ status, total: 15000, deposit: 7500 });
    }
  });

  it("answers what the note left outside the catalog", async () => {
    await save(base({ missing: ["No está en tu catálogo: Barandal (3 ml)", "No está en tu catálogo: Portón", 'La nota menciona precios o pide cambiarlos ("a 100"). Coticé solo con tus precios; si alguno cambió, actualízalo en Mis precios.'] }));
    await patch({ lineItems: [{ lineItem: 0, quantity: 10 }, { custom: { concept: "Barandal", unit: "ml" }, quantity: 3, unitPrice: 900 }] });
    expect((await readStored("n-1"))?.missing).toEqual(["No está en tu catálogo: Portón"]);
  });
});

describe("duplicating what was negotiated", () => {
  it("goes back to today's prices without the discount, keeps the free-form concept and says so", async () => {
    await save(base());
    await patch({
      lineItems: [{ lineItem: 0, quantity: 10, unitPrice: 100 }, { custom: { concept: "Retirar tinaco viejo", unit: "servicio" }, quantity: 1, unitPrice: 800 }],
      discount: { type: "total", value: 1500 },
    });
    const original = (await readStored("n-1"))!;
    const copy = duplicateQuote(original, { id: "n-2", catalog: await listCatalog(account().businessId) });
    expect(copy.items.map((i) => [i.description, i.unitPrice])).toEqual([["Sellado de grietas y fisuras", 180], ["Retirar tinaco viejo", 800]]);
    expect(copy).toMatchObject({ subtotal: 2600, iva: 416, total: 3016, deposit: 1508 });
    expect(copy).not.toHaveProperty("discountRule");
    expect(savings(original)).toBe(588);
    expect(leftOutOfCopy(copy)).toBe("Sin el descuento de $588.00");
  });
});
