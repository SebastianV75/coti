import { describe, expect, it } from "vitest";
import { isMatch, normalizeSearch } from "@/lib/search";

describe("buscar", () => {
  it("quita acentos, mayúsculas y espacios de más", () => {
    expect(normalizeSearch("  Plomería   Fina ")).toBe("plomeria fina");
  });

  it("encuentra todas las palabras en cualquier orden", () => {
    const row = "Laura Mendoza COT-2026-0101 Impermeabilización de azotea";
    expect(isMatch(row, "azotea laura")).toBe(true);
    expect(isMatch(row, "impermeabilizacion")).toBe(true);
    expect(isMatch(row, "0101")).toBe(true);
    expect(isMatch(row, "laura pintura")).toBe(false);
  });

  it("sin término, todo coincide", () => {
    expect(isMatch("lo que sea", "   ")).toBe(true);
  });
});
