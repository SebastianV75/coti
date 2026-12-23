import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/catalog";
import {
  CATALOG_LIMITS,
  conceptInputSchema,
  increaseOf,
  parseAmount,
  priceWithIncrease,
} from "@/lib/catalog-input";
import { typePrice, type PriceFields } from "@/lib/catalog-limits";
import { parsePastedList } from "@/lib/pasted-list";

describe("price with cost and markup", () => {
  it("the markup is over the cost and the price is rounded to cents", () => {
    expect(priceWithIncrease(100, 30)).toBe(130);
    expect(priceWithIncrease(1900, 47.4)).toBe(2800.6);
    expect(priceWithIncrease(33.33, 10)).toBe(36.66);
    expect(priceWithIncrease(500, 0)).toBe(500);
  });

  it("increaseOf is the inverse, with one decimal, and null without cost", () => {
    expect(increaseOf(100, 130)).toBe(30);
    expect(increaseOf(1900, 2800)).toBe(47.4);
    expect(increaseOf(100, 90)).toBe(-10);
    expect(increaseOf(0, 100)).toBeNull();
    expect(increaseOf(undefined, 100)).toBeNull();
  });

  it("parseAmount reads amounts as they are written in Mexico or come out of Excel", () => {
    expect(parseAmount("$1,450.50")).toBe(1450.5);
    expect(parseAmount("1.450,50")).toBe(1450.5);
    expect(parseAmount("1450,5")).toBe(1450.5);
    expect(parseAmount("12,000")).toBe(12000);
    expect(parseAmount("MXN 300")).toBe(300);
    expect(parseAmount("$ 95 pesos")).toBe(95);
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
    expect(parseAmount(Number.NaN)).toBeNull();
  });
});

describe("conceptoInputSchema", () => {
  const ok = { concept: "Carga de gas R410", category: "Climas", unit: "kg", price: "$450" };

  it("normalizes unit, amounts and text", () => {
    const r = conceptInputSchema.parse({ ...ok, unit: "Kgs", cost: "" , concept: "  Carga   de gas R410 " });
    expect(r).toEqual({ concept: "Carga de gas R410", category: "Climas", unit: "kg", price: 450 });
    expect(conceptInputSchema.parse({ ...ok, unit: "pza", cost: "300" })).toMatchObject({ unit: "pieza", cost: 300 });
    expect(conceptInputSchema.parse({ ...ok, unit: "jornada" }).unit).toBe("día");
    expect(conceptInputSchema.parse({ ...ok, unit: "hr" }).unit).toBe("hora");
  });

  it("rejects unknown units, out-of-range prices and empty or long texts", () => {
    const msg = (v: Record<string, unknown>) => {
      const r = conceptInputSchema.safeParse({ ...ok, ...v });
      return r.success ? null : r.error.issues[0].message;
    };
    expect(msg({ unit: "galaxia" })).toMatch(/Unidad no reconocida: usa m², ml/);
    expect(msg({ price: 0 })).toMatch(/mayor que cero/);
    expect(msg({ price: "99999999" })).toBe("El precio no puede pasar de $1,000,000.");
    expect(msg({ cost: -5 })).toMatch(/negativo/);
    expect(msg({ concept: "x" })).toMatch(/Escribe el concepto/);
    expect(msg({ concept: "a".repeat(CATALOG_LIMITS.concept + 1) })).toMatch(/no puede pasar de 120/);
    expect(msg({ category: "" })).toMatch(/Escribe la categoría/);
    expect(msg({ concept: "<b>negrita</b>" })).toBe("Quita los signos < y > del concepto.");
    expect(msg({ category: "Climas <1" })).toBe("Quita los signos < y > de la categoría.");
  });
});

describe("parseListaPegada", () => {
  it("reads Excel TSV without a header, in the order concept, unit, price, category, cost", () => {
    const r = parsePastedList(
      "Instalación de minisplit 1 ton\tservicio\t$2,800\tClimas\t1900\nCarga de gas R410\tkg\t450\tClimas\n"
    );
    expect(r.separator).toBe("tab");
    expect(r.header).toBe(false);
    expect(r.valid).toEqual([
      { concept: "Instalación de minisplit 1 ton", unit: "servicio", price: 2800, category: "Climas", cost: 1900 },
      { concept: "Carga de gas R410", unit: "kg", price: 450, category: "Climas" },
    ]);
  });

  it("detects the header and respects the order of its columns", () => {
    const r = parsePastedList(
      "Categoría\tDescripción\tPrecio de costo\tPrecio de venta\tUnidad\nClimas\tMantenimiento de minisplit\t350\t650\tservicio"
    );
    expect(r.header).toBe(true);
    expect(r.rows[0]).toMatchObject({ row: 2, ok: true });
    expect(r.valid).toEqual([
      { concept: "Mantenimiento de minisplit", unit: "servicio", price: 650, category: "Climas", cost: 350 },
    ]);
  });

  it("reads CSV with quotes and amounts with commas, and semicolon CSV", () => {
    const csv = parsePastedList('concepto,unidad,precio\n"Tubo de cobre 1/4"", rollo",ml,"1,250.00"\nCodo,pieza,35');
    expect(csv.separator).toBe("coma");
    expect(csv.header).toBe(true);
    expect(csv.valid.map((v) => [v.concept, v.price, v.category])).toEqual([
      ['Tubo de cobre 1/4", rollo', 1250, "General"],
      ["Codo", 35, "General"],
    ]);

    const pc = parsePastedList("Resane de muro;m²;40,50;Pintura\nLija;pieza;12;Pintura");
    expect(pc.separator).toBe("punto y coma");
    expect(pc.valid.map((v) => v.price)).toEqual([40.5, 12]);
  });

  it("marks invalid rows with the reason and does not load them", () => {
    const r = parsePastedList(
      [
        "Instalación de minisplit\tservicio\t2800\tClimas",
        "Sin precio\tservicio",
        "Mantenimiento\tgalaxia\t300",
        "Gratis\tservicio\t0",
        "Instalación de minisplit\tservicio\t2900\tclimas",
      ].join("\n")
    );
    expect(r.valid).toHaveLength(1);
    const errors = r.rows.filter((f) => !f.ok).map((f) => (f.ok ? "" : `${f.row}: ${f.reason}`));
    expect(errors).toEqual([
      "2: Falta el precio.",
      expect.stringMatching(/^3: Unidad no reconocida/),
      "4: El precio debe ser mayor que cero.",
      "5: Repetido: ya viene más arriba en lo que pegaste.",
    ]);
  });

  it("explains how to separate the columns when they come separated by spaces", () => {
    const r = parsePastedList("Codo pieza 35\nTubo de cobre ml 120");
    expect(r.valid).toEqual([]);
    expect(r.rows.map((f) => (f.ok ? "" : f.reason))).toEqual(Array(2).fill(expect.stringMatching(/coma, punto y coma o tabulador/)));
  });

  it("warns about the concepts already in the list", () => {
    const seed = CATALOG[0];
    const r = parsePastedList(`${seed.concept}\t${seed.unit}\t1\t${seed.category}`, { existing: CATALOG });
    expect(r.valid).toEqual([]);
    expect(r.rows[0]).toMatchObject({ ok: false, reason: expect.stringMatching(/^Ya está en tu lista/) });
  });

  it("does not read more rows than allowed per import", () => {
    const text = Array.from({ length: CATALOG_LIMITS.maxImportRows + 5 }, (_, i) => `Concepto ${i}\tpieza\t10`).join("\n");
    const r = parsePastedList(text);
    expect(r.valid).toHaveLength(CATALOG_LIMITS.maxImportRows);
    expect(r.rows.filter((f) => !f.ok)).toHaveLength(5);
  });

  it("empty text produces no rows", () => {
    expect(parsePastedList("  \n\n").rows).toEqual([]);
  });
});

describe("typing the cost, the markup and the price", () => {
  /** Key by key from an empty field, as on a phone: every step is a value the form sees. */
  const type = (from: PriceFields, field: "price" | "cost" | "increase", text: string) => {
    const steps: PriceFields[] = [];
    let now = typePrice(from, field, "");
    for (let i = 1; i <= text.length; i++) steps.push((now = typePrice(now, field, text.slice(0, i))));
    return { now, prices: steps.map((s) => s.price), increases: steps.map((s) => s.increase) };
  };
  const noCost: PriceFields = { price: "35", cost: "", increase: "", byIncrease: false };

  it("the first cost never moves the price, on any digit", () => {
    const r = type(noCost, "cost", "15");
    expect(r.prices).toEqual(["35", "35"]);
    expect(r.increases).toEqual(["3400", "133.3"]);
    // Correcting it does not either.
    expect(type(r.now, "cost", "20").now).toMatchObject({ price: "35", increase: "75" });
  });

  it("with a markup saved or typed, the cost moves the price", () => {
    const saved: PriceFields = { price: "130", cost: "100", increase: "30", byIncrease: true };
    expect(type(saved, "cost", "200").now).toMatchObject({ price: "260", increase: "30" });
    const typed = type(type(noCost, "cost", "15").now, "increase", "50").now;
    expect(typed.price).toBe("22.5");
    expect(type(typed, "cost", "20").now.price).toBe("30");
  });

  it("a price typed by hand stays when the cost changes afterwards", () => {
    const saved: PriceFields = { price: "130", cost: "100", increase: "30", byIncrease: true };
    const byHand = type(saved, "price", "150").now;
    expect(byHand.increase).toBe("50");
    expect(type(byHand, "cost", "120").now).toMatchObject({ price: "150", increase: "25" });
  });
});
