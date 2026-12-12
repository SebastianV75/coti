import { describe, expect, it } from "vitest";
import { CATALOG, OFICIOS, OFICIO_LABEL, categoriaKey, categoriasDe, etiquetaOficio, priceFor } from "@/lib/catalog";
import { listQuotes } from "@/lib/db";
import { setupTempData } from "./helpers";

describe("catálogo", () => {
  it("cada entrada de ejemplo tiene id, precio positivo, unidad y una categoría de los oficios de siempre", () => {
    for (const p of CATALOG) {
      expect(p.id).toMatch(/^[a-z0-9-]+$/);
      expect(p.precio).toBeGreaterThan(0);
      expect(p.unidad.length).toBeGreaterThan(0);
      expect(OFICIOS).toContain(categoriaKey(p.categoria));
    }
    expect(new Set(CATALOG.map((p) => p.id)).size).toBe(CATALOG.length);
  });

  it("no repite conceptos dentro de una categoría", () => {
    const keys = CATALOG.map((p) => `${categoriaKey(p.categoria)}|${p.concepto.toLowerCase()}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("la categoría de cada oficio de siempre coincide con su etiqueta y tiene al menos un concepto", () => {
    expect(categoriasDe(CATALOG).map(categoriaKey).sort()).toEqual([...OFICIOS].sort());
    for (const o of OFICIOS) {
      expect(OFICIO_LABEL[o]).toBeTruthy();
      expect(categoriaKey(OFICIO_LABEL[o])).toBe(o);
      expect(CATALOG.some((p) => categoriaKey(p.categoria) === o)).toBe(true);
    }
  });

  it("categoriaKey ignora acentos, mayúsculas y espacios", () => {
    expect(categoriaKey("  Impermeabilización ")).toBe("impermeabilizacion");
    expect(categoriaKey("Climas y Refrigeración")).toBe(categoriaKey("climas y refrigeracion"));
  });

  it("etiquetaOficio muestra los slugs de cotizaciones guardadas y deja pasar categorías nuevas", () => {
    expect(etiquetaOficio("plomeria")).toBe("Plomería");
    expect(etiquetaOficio("Climas")).toBe("Climas");
  });

  it("priceFor ignora mayúsculas y exige el oficio correcto", () => {
    expect(priceFor("pintura", "PINTURA VINÍLICA INTERIOR (2 MANOS)")?.precio).toBe(95);
    expect(priceFor("plomeria", "Pintura vinílica interior (2 manos)")).toBeUndefined();
    expect(priceFor("pintura", "no existe")).toBeUndefined();
  });
});

describe("cálculo de las cotizaciones de ejemplo (IVA 16 %, anticipo 50 %)", () => {
  setupTempData();

  it("subtotal, IVA, total y anticipo son consistentes", async () => {
    const quotes = await listQuotes();
    expect(quotes.length).toBeGreaterThan(0);
    for (const q of quotes) {
      const sumItems = Math.round(q.items.reduce((s, i) => s + i.total, 0) * 100) / 100;
      expect(q.subtotal).toBe(sumItems);
      expect(q.iva).toBeCloseTo(q.subtotal * 0.16, 2);
      expect(q.total).toBeCloseTo(q.subtotal + q.iva, 2);
      expect(q.anticipo).toBeCloseTo(q.total * 0.5, 2);
      for (const i of q.items) expect(i.total).toBeCloseTo(i.cantidad * i.precioUnitario, 2);
    }
  });
});
