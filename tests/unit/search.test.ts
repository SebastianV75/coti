import { describe, expect, it } from "vitest";
import { isMatch, normalizeSearch } from "@/lib/search";

describe("buscar", () => {
  it("strips accents, case and extra spaces", () => {
    expect(normalizeSearch("  Plomería   Fina ")).toBe("plomeria fina");
  });

  it("finds all the words in any order", () => {
    const row = "Laura Mendoza COT-2026-0101 Impermeabilización de azotea";
    expect(isMatch(row, "azotea laura")).toBe(true);
    expect(isMatch(row, "impermeabilizacion")).toBe(true);
    expect(isMatch(row, "0101")).toBe(true);
    expect(isMatch(row, "laura pintura")).toBe(false);
  });

  it("without a term, everything matches", () => {
    expect(isMatch("lo que sea", "   ")).toBe(true);
  });
});
