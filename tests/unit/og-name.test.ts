import { describe, expect, it } from "vitest";
import { ogName } from "@/lib/og-name";

describe("ogName", () => {
  it("keeps names as they are written in Mexico", () => {
    for (const name of ["Peña & Güemes S.A. de C.V.", "Plomería “El Ñoño” 24/7", "Muñoz + Hijos, 1° de Mayo", "D´Luxe | Acabados"]) expect(ogName(name)).toBe(name);
  });
  it("takes out what would have to be asked to a server outside", () => {
    expect(ogName("Plomería 🔧 García")).toBe("Plomería García");
    expect(ogName("👷🏽‍♂️ Obras 1️⃣")).toBe("Obras 1");
    expect(ogName("Obras García ‼️")).toBe("Obras García");
    expect(ogName("Kovač®")).toBe("Kovac");
  });
  it("is empty when nothing can be drawn, so the Coti brand takes its place", () => {
    expect(ogName("🔧🔧")).toBe("");
    expect(ogName("山田")).toBe("");
  });
});
