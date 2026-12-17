import { describe, expect, it } from "vitest";
import { responsable } from "@/lib/legal";

describe("responsable", () => {
  const completo = {
    COTI_RESPONSABLE: " Ana Ruiz ",
    COTI_RESPONSABLE_DOMICILIO: "Calle 1, Guadalajara",
    COTI_RESPONSABLE_CORREO: "hola@ejemplo.mx",
  };

  it("sale completo o no sale: con un dato faltante las páginas quedan como borrador", () => {
    expect(responsable(completo)).toEqual({ nombre: "Ana Ruiz", domicilio: "Calle 1, Guadalajara", correo: "hola@ejemplo.mx" });
    for (const k of Object.keys(completo)) expect(responsable({ ...completo, [k]: " " })).toBeNull();
  });
});
