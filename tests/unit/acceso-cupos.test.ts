import { describe, expect, it } from "vitest";
import { CUPOS_CODIGO, cabeOtroCodigo, correoCanonico } from "@/lib/acceso";

describe("cupos de códigos de acceso", () => {
  it("la clave del cupo es el buzón: sin +etiqueta y, en Gmail, sin puntos", () => {
    expect(correoCanonico("v.ic.tima+promo@gmail.com")).toBe("victima@gmail.com");
    expect(correoCanonico("victima@googlemail.com")).toBe("victima@gmail.com");
    expect(correoCanonico("nombre.apellido+x@ejemplo.mx")).toBe("nombre.apellido@ejemplo.mx");
  });

  it("hay un tope global de códigos mandados por toda la app", () => {
    for (let i = 0; i < CUPOS_CODIGO.global; i++) {
      expect(cabeOtroCodigo(`persona${i}@ejemplo.mx`, `10.0.${i >> 8}.${i & 255}`).ok).toBe(true);
    }
    const r = cabeOtroCodigo("otra@ejemplo.mx", "10.9.9.9");
    expect(r.ok).toBe(false);
    expect(r.retryAfter).toBeGreaterThan(0);
  });
});
