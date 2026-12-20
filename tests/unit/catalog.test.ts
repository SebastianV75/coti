import { describe, expect, it } from "vitest";
import { CATALOG, TRADE_LABEL, categoryKey, categoriesOf, tradeLabel } from "@/lib/catalog";

/** Slugs stored by the quotes of the early versions. */
const TRADES = Object.keys(TRADE_LABEL);

describe("catalog", () => {
  it("each example entry has id, positive price, unit and a category from the usual trades", () => {
    for (const p of CATALOG) {
      expect(p.id).toMatch(/^[a-z0-9-]+$/);
      expect(p.price).toBeGreaterThan(0);
      expect(p.unit.length).toBeGreaterThan(0);
      expect(TRADES).toContain(categoryKey(p.category));
    }
    expect(new Set(CATALOG.map((p) => p.id)).size).toBe(CATALOG.length);
  });

  it("does not repeat concepts within a category", () => {
    const keys = CATALOG.map((p) => `${categoryKey(p.category)}|${p.concept.toLowerCase()}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("the category of each usual trade matches its label and has at least one concept", () => {
    expect(categoriesOf(CATALOG).map(categoryKey).sort()).toEqual([...TRADES].sort());
    for (const o of TRADES) {
      expect(TRADE_LABEL[o]).toBeTruthy();
      expect(categoryKey(TRADE_LABEL[o])).toBe(o);
      expect(CATALOG.some((p) => categoryKey(p.category) === o)).toBe(true);
    }
  });

  it("categoryKey ignores accents, case and spaces", () => {
    expect(categoryKey("  Impermeabilización ")).toBe("impermeabilizacion");
    expect(categoryKey("Climas y Refrigeración")).toBe(categoryKey("climas y refrigeracion"));
  });

  it("tradeLabel shows the slugs of saved quotes and lets new categories through", () => {
    expect(tradeLabel("plomeria")).toBe("Plomería");
    expect(tradeLabel("Climas")).toBe("Climas");
  });
});
