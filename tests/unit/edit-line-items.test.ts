import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { addConcept } from "@/lib/catalog-store";
import { CATALOG } from "@/lib/catalog";
import { applyLineItems, quantityQuestions, removeResolvedMissing } from "@/lib/edit-line-items";
import { AppError } from "@/lib/errors";
import { calculateTotals } from "@/lib/pricing";
import { MAX_LINE_ITEMS, editQuoteBodySchema } from "@/lib/schemas";
import type { LineItem } from "@/lib/types";
import { ctxId, account, save, readStored, makeQuote, request, setupDb } from "./helpers";

setupDb();

function patch(id: string, body: unknown) {
  return quoteRoute.PATCH(
    request(`/api/quotes/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    ctxId(id)
  );
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const items: LineItem[] = [
  { description: "Limpieza y preparación de superficie", quantity: 78, unit: "m²", unitPrice: 35, total: 2730, calculation: "6 × 13 = 78 m²", source: "note", unitCost: 20 },
  { description: "Impermeabilizante acrílico 5 años (3 capas)", quantity: 78, unit: "m²", unitPrice: 210, total: 16380, unitCost: 120 },
];
const missing = [
  'Falta la cantidad de "Sellado de grietas y fisuras" (ml): medir en la visita.',
  'Confirmar en la visita: 78 m² de "Limpieza y preparación de superficie" (estimado).',
  "Confirmar si el cliente quiere acabado blanco.",
];
const base = () => makeQuote({ id: "ed-1", items, subtotal: 19110, iva: 3057.6, total: 22167.6, deposit: 11083.8, missing });

const issue = (body: unknown) => {
  const r = editQuoteBodySchema.safeParse(body);
  return r.success ? null : r.error.issues[0]?.message;
};

describe("editarCotizacionBodySchema", () => {
  it("accepts existing line items and new concepts with their quantity", () => {
    expect(issue({ lineItems: [{ lineItem: 0, quantity: 10 }, { conceptId: "imp-grietas", quantity: 12.5 }] })).toBeNull();
  });

  it("rejects prices, totals or costs sent by the client", () => {
    expect(issue({ lineItems: [{ lineItem: 0, quantity: 1, unitPrice: 1 }] })).toMatch(/nunca precios/);
    expect(issue({ lineItems: [{ conceptId: "imp-grietas", quantity: 1, total: 1 }] })).toMatch(/nunca precios/);
    expect(issue({ lineItems: [{ conceptId: "imp-grietas", quantity: 1, unitCost: 0 }] })).toMatch(/nunca precios/);
    expect(issue({ lineItems: [{ lineItem: 0, quantity: 1 }], total: 1 })).toMatch(/Solo se mandan las partidas/);
  });

  it("rejects invalid quantities", () => {
    for (const quantity of [0, -3, 0.001, "5", null, undefined, Infinity]) {
      expect(issue({ lineItems: [{ lineItem: 0, quantity }] }), String(quantity)).not.toBeNull();
    }
  });

  it("rejects the empty list, too many line items and ambiguous shapes", () => {
    expect(issue({ lineItems: [] })).toMatch(/al menos una partida/);
    expect(issue({ lineItems: "x" })).not.toBeNull();
    expect(issue({ lineItems: Array.from({ length: MAX_LINE_ITEMS + 1 }, (_, i) => ({ lineItem: i, quantity: 1 })) })).toMatch(/Máximo/);
    expect(issue({ lineItems: [{ lineItem: 0, conceptId: "imp-grietas", quantity: 1 }] })).toMatch(/no las dos/);
    expect(issue({ lineItems: [{ quantity: 1 }] })).toMatch(/no las dos/);
    expect(issue({ lineItems: [{ lineItem: -1, quantity: 1 }] })).toMatch(/Partida inválida/);
    expect(issue({ lineItems: [{ lineItem: 1.5, quantity: 1 }] })).toMatch(/Partida inválida/);
  });
});

describe("aplicarPartidas", () => {
  it("does not apply a quantity to another concept if the quote changed on another screen", () => {
    const { description } = items[0];
    expect(applyLineItems(base(), [{ lineItem: 0, description, quantity: 70 }], CATALOG).items[0].quantity).toBe(70);
    expect(() => applyLineItems(base(), [{ lineItem: 1, description, quantity: 70 }], CATALOG)).toThrow(
      expect.objectContaining({ status: 409 })
    );
  });

  it("changes quantities, removes and adds, with server prices and the agent's totals", () => {
    const r = applyLineItems(base(), [{ lineItem: 1, quantity: 80 }, { conceptId: "imp-grietas", quantity: 12 }], CATALOG);
    expect(r.items.map((i) => [i.description, i.quantity, i.unitPrice, i.total])).toEqual([
      ["Impermeabilizante acrílico 5 años (3 capas)", 80, 210, 16800],
      ["Sellado de grietas y fisuras", 12, 180, 2160],
    ]);
    // What was already there keeps its saved cost.
    expect(r.items[0].unitCost).toBe(120);
    expect(r).toMatchObject({ subtotal: 18960, iva: 3033.6, total: 21993.6, deposit: 10996.8 });
    expect(r).toMatchObject(calculateTotals(r.items, base().depositRule));
  });

  it("a line item without change stays the same; with a new quantity it loses Coti's calculation", () => {
    const same = applyLineItems(base(), [{ lineItem: 0, quantity: 78 }], CATALOG);
    expect(same.items[0]).toEqual(items[0]);
    const changed = applyLineItems(base(), [{ lineItem: 0, quantity: 70 }], CATALOG);
    expect(changed.items[0]).toEqual({ description: items[0].description, quantity: 70, unit: "m²", unitPrice: 35, total: 2450, unitCost: 20 });
  });

  it("rounds the quantity to cents", () => {
    expect(applyLineItems(base(), [{ lineItem: 0, quantity: 10.456 }], CATALOG).items[0].quantity).toBe(10.46);
  });

  it("rejects ids that do not exist, line items out of range, repeated ones and quantities over the cap", () => {
    const err = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).status).toBe(400);
        return (e as AppError).message;
      }
      throw new Error("did not throw");
    };
    expect(err(() => applyLineItems(base(), [{ conceptId: "no-existe", quantity: 1 }], CATALOG))).toMatch(/Mis precios/);
    expect(err(() => applyLineItems(base(), [{ lineItem: 5, quantity: 1 }], CATALOG))).toMatch(/ya no está/);
    expect(err(() => applyLineItems(base(), [{ lineItem: 0, quantity: 1 }, { lineItem: 0, quantity: 2 }], CATALOG))).toMatch(/dos veces/);
    expect(err(() => applyLineItems(base(), [{ conceptId: "imp-grietas", quantity: 1 }, { conceptId: "imp-grietas", quantity: 1 }], CATALOG))).toMatch(/dos veces/);
    expect(err(() => applyLineItems(base(), [{ lineItem: 0, quantity: 1 }, { conceptId: "imp-limpieza", quantity: 1 }], CATALOG))).toMatch(/ya está/);
    expect(err(() => applyLineItems(base(), [{ lineItem: 0, quantity: 5001 }], CATALOG))).toMatch(/no puede pasar de 5,000 m²/);
    // The unit goes in the plural: «20 servicios», not «20 servicio».
    expect(err(() => applyLineItems(base(), [{ conceptId: "plo-visita", quantity: 21 }], CATALOG))).toMatch(/no puede pasar de 20 servicios\./);
    expect(err(() => applyLineItems(base(), [{ conceptId: "imp-refuerzo-tinaco", quantity: 21 }], CATALOG))).toMatch(/servicio/);
  });

  it("removes the missing item of the added concept or of the one with a changed quantity; leaves the rest", () => {
    const r = applyLineItems(base(), [{ lineItem: 0, quantity: 70 }, { conceptId: "imp-grietas", quantity: 12 }], CATALOG);
    expect(r.missing).toEqual(["Confirmar si el cliente quiere acabado blanco."]);
    // With no change to the line item, its missing item stays.
    const noChange = applyLineItems(base(), [{ lineItem: 0, quantity: 78 }], CATALOG);
    expect(noChange.missing).toEqual(missing);
  });

  it("removeResolvedMissing only matches Coti phrases with the concept between quotes", () => {
    const fs = [
      ...missing,
      "No está en tu catálogo: Sellado de grietas y fisuras",
      "No encontré conceptos de tu catálogo para este trabajo: completa la cotización después de la visita.",
    ];
    expect(removeResolvedMissing(fs, ["Sellado de grietas y fisuras"], true)).toEqual([
      missing[1],
      missing[2],
      "No está en tu catálogo: Sellado de grietas y fisuras",
    ]);
    expect(removeResolvedMissing(fs, [], false)).toEqual(fs);
  });
});

describe("preguntasDeCantidad", () => {
  it("asks only the quantity missing items with a Mis precios concept that is not a line item", () => {
    const fs = [
      ...missing,
      'Falta la cantidad de "Concepto que ya no existe" (pza): medir en la visita.',
      // It is already a line item: asking it would duplicate the concept.
      'Falta la cantidad de "Limpieza y preparación de superficie" (m²): medir en la visita.',
    ];
    const r = quantityQuestions(fs, CATALOG, items);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ missingItem: missing[0], conceptId: "imp-grietas", unit: "ml" });
    expect(r[0].limit).toBeGreaterThan(0);
    expect(quantityQuestions(undefined, CATALOG, items)).toEqual([]);
  });

  it("when the quantity is saved with the line items PATCH, the missing item disappears", () => {
    const [p] = quantityQuestions(missing, CATALOG, items);
    const r = applyLineItems(base(), [{ lineItem: 0, quantity: 78 }, { lineItem: 1, quantity: 78 }, { conceptId: p.conceptId, quantity: 9 }], CATALOG);
    expect(r.items).toHaveLength(3);
    expect(r.missing).not.toContain(p.missingItem);
  });
});

describe("PATCH /api/quotes/[id] · edit line items", () => {
  it("saves in draft, recalculates and the response carries no costs", async () => {
    const mesh = await addConcept(account().businessId, { category: "Impermeabilización", concept: "Malla de refuerzo", unit: "m²", price: 60, cost: 25 });
    await save(base());
    const res = await patch("ed-1", { lineItems: [{ lineItem: 1, quantity: 78 }, { conceptId: mesh.id, quantity: 10 }] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toMatch(/unitCost/);
    expect(body.quote).toMatchObject({ subtotal: 16980, iva: 2716.8, total: 19696.8, deposit: 9848.4 });

    // What is saved does keep the costs: the owner's estimated profit is recalculated on its own.
    const saved = await readStored("ed-1");
    expect(saved?.items.map((i) => i.unitCost)).toEqual([120, 25]);
    expect(saved?.total).toBe(19696.8);
  });

  it("applies in sent", async () => {
    await save({ ...base(), status: "sent" });
    expect((await patch("ed-1", { lineItems: [{ lineItem: 0, quantity: 1 }] })).status).toBe(200);
  });

  it("does not apply in accepted, deposit paid or lost", async () => {
    for (const status of ["accepted", "deposit_paid", "lost"] as const) {
      const id = `ed-${status}`;
      await save({ ...base(), id, status });
      const res = await patch(id, { lineItems: [{ lineItem: 0, quantity: 1 }] });
      expect(res.status, status).toBe(400);
      expect((await res.json()).error).toMatch(/borrador o enviada/);
      expect((await readStored(id))?.total).toBe(22167.6);
    }
  });

  it("rejects client prices and unknown ids without changing anything", async () => {
    await save(base());
    expect((await patch("ed-1", { lineItems: [{ lineItem: 0, quantity: 1, unitPrice: 1 }] })).status).toBe(400);
    const res = await patch("ed-1", { lineItems: [{ conceptId: "inventado", quantity: 1 }] });
    expect(res.status).toBe(400);
    expect((await readStored("ed-1"))?.total).toBe(22167.6);
  });

  it("404 if it does not exist", async () => {
    expect((await patch("no-existe", { lineItems: [{ lineItem: 0, quantity: 1 }] })).status).toBe(404);
  });
});
