import { describe, expect, it } from "vitest";
import { CATALOG, TRADE_LABEL, categoryKey, categoriesOf, tradeLabel } from "@/lib/catalog";

/** Slugs que guardan las cotizaciones de las primeras versiones. */
const TRADES = Object.keys(TRADE_LABEL);

describe("catálogo", () => {
  it("cada entrada de ejemplo tiene id, precio positivo, unidad y una categoría de los oficios de siempre", () => {
    for (const p of CATALOG) {
      expect(p.id).toMatch(/^[a-z0-9-]+$/);
      expect(p.price).toBeGreaterThan(0);
      expect(p.unit.length).toBeGreaterThan(0);
      expect(TRADES).toContain(categoryKey(p.category));
    }
    expect(new Set(CATALOG.map((p) => p.id)).size).toBe(CATALOG.length);
  });

  it("no repite conceptos dentro de una categoría", () => {
    const keys = CATALOG.map((p) => `${categoryKey(p.category)}|${p.concept.toLowerCase()}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("la categoría de cada oficio de siempre coincide con su etiqueta y tiene al menos un concepto", () => {
    expect(categoriesOf(CATALOG).map(categoryKey).sort()).toEqual([...TRADES].sort());
    for (const o of TRADES) {
      expect(TRADE_LABEL[o]).toBeTruthy();
      expect(categoryKey(TRADE_LABEL[o])).toBe(o);
      expect(CATALOG.some((p) => categoryKey(p.category) === o)).toBe(true);
    }
  });

  it("categoriaKey ignora acentos, mayúsculas y espacios", () => {
    expect(categoryKey("  Impermeabilización ")).toBe("impermeabilizacion");
    expect(categoryKey("Climas y Refrigeración")).toBe(categoryKey("climas y refrigeracion"));
  });

  it("etiquetaOficio muestra los slugs de cotizaciones guardadas y deja pasar categorías nuevas", () => {
    expect(tradeLabel("plomeria")).toBe("Plomería");
    expect(tradeLabel("Climas")).toBe("Climas");
  });
});
