import { describe, expect, it } from "vitest";
import { CODE_QUOTAS, canSendAnotherCode, canonicalEmail } from "@/lib/access";

describe("cupos de códigos de acceso", () => {
  it("la clave del cupo es el buzón: sin +etiqueta y, en Gmail, sin puntos", () => {
    expect(canonicalEmail("v.ic.tima+promo@gmail.com")).toBe("victima@gmail.com");
    expect(canonicalEmail("victima@googlemail.com")).toBe("victima@gmail.com");
    expect(canonicalEmail("nombre.apellido+x@ejemplo.mx")).toBe("nombre.apellido@ejemplo.mx");
  });

  it("hay un tope global de códigos mandados por toda la app", () => {
    for (let i = 0; i < CODE_QUOTAS.global; i++) {
      expect(canSendAnotherCode(`persona${i}@ejemplo.mx`, `10.0.${i >> 8}.${i & 255}`).ok).toBe(true);
    }
    const r = canSendAnotherCode("otra@ejemplo.mx", "10.9.9.9");
    expect(r.ok).toBe(false);
    expect(r.retryAfter).toBeGreaterThan(0);
  });
});
