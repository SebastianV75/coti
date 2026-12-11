import { describe, expect, it } from "vitest";
import { CATALOG, OFICIOS, OFICIO_LABEL, priceFor } from "@/lib/catalog";
import { listQuotes } from "@/lib/db";
import { setupTempData } from "./helpers";

describe("catálogo", () => {
  it("cada entrada tiene precio positivo, unidad y oficio conocido", () => {
    for (const p of CATALOG) {
      expect(p.precio).toBeGreaterThan(0);
      expect(p.unidad.length).toBeGreaterThan(0);
      expect(OFICIOS).toContain(p.oficio);
    }
  });

  it("no repite conceptos dentro de un oficio", () => {
    const keys = CATALOG.map((p) => `${p.oficio}|${p.concepto.toLowerCase()}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("todos los oficios tienen etiqueta y al menos un concepto", () => {
    for (const o of OFICIOS) {
      expect(OFICIO_LABEL[o]).toBeTruthy();
      expect(CATALOG.some((p) => p.oficio === o)).toBe(true);
    }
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
