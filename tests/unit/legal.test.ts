import { describe, expect, it } from "vitest";
import { contactName } from "@/lib/legal";

describe("responsable", () => {
  const full = {
    COTI_RESPONSABLE: " Ana Ruiz ",
    COTI_RESPONSABLE_DOMICILIO: "Calle 1, Guadalajara",
    COTI_RESPONSABLE_CORREO: "hola@ejemplo.mx",
  };

  it("it comes out complete or not at all: with a missing item the pages stay as a draft", () => {
    expect(contactName(full)).toEqual({ name: "Ana Ruiz", homeAddress: "Calle 1, Guadalajara", email: "hola@ejemplo.mx" });
    for (const k of Object.keys(full)) expect(contactName({ ...full, [k]: " " })).toBeNull();
  });
});
