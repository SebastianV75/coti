import { describe, expect, it } from "vitest";
import { isMatch, matchesNumber, normalizeSearch, searchNumbers } from "@/lib/search";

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

  it("finds a quote by the client's phone or by the total, however they are written", () => {
    const row = searchNumbers("523312345678", 12500.5);
    for (const term of ["3312345678", "33 1234 5678", "33-1234-5678", "+52 (33) 1234 5678", "5678"]) {
      expect(matchesNumber(row, term), term).toBe(true);
    }
    for (const term of ["12500", "12,500", "$12,500.50", "$ 12,5", "125"]) expect(matchesNumber(row, term), term).toBe(true);
    // Few digits or a mix with letters is not a phone nor an amount.
    for (const term of ["12", "567", "500", "COT-2026-0101", "9999", ""]) expect(matchesNumber(row, term), term).toBe(false);
    expect(matchesNumber(searchNumbers("", 0), "3312")).toBe(false);
  });
});
