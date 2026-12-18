import { describe, expect, it } from "vitest";
import { coincide, normalizarBusqueda } from "@/lib/buscar";

describe("buscar", () => {
  it("quita acentos, mayúsculas y espacios de más", () => {
    expect(normalizarBusqueda("  Plomería   Fina ")).toBe("plomeria fina");
  });

  it("encuentra todas las palabras en cualquier orden", () => {
    const fila = "Laura Mendoza COT-2026-0101 Impermeabilización de azotea";
    expect(coincide(fila, "azotea laura")).toBe(true);
    expect(coincide(fila, "impermeabilizacion")).toBe(true);
    expect(coincide(fila, "0101")).toBe(true);
    expect(coincide(fila, "laura pintura")).toBe(false);
  });

  it("sin término, todo coincide", () => {
    expect(coincide("lo que sea", "   ")).toBe(true);
  });
});
