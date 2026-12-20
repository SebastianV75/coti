import { describe, expect, it } from "vitest";
import {
  MEASUREMENTS_NOTICE,
  detailsToComplete,
  clientMissing,
  missingName,
  missingPhone,
  normalizeName,
  normalizePhone,
  removeMissing,
} from "@/lib/client-details";

const client = (name: string, phone: string) => ({ name, phone, address: "" });

describe("lib/cliente", () => {
  it("normalizarTelefono deja 52 + 10 dígitos o null", () => {
    expect(normalizePhone("33 1234 5678")).toBe("523312345678");
    expect(normalizePhone("(33) 1234-5678")).toBe("523312345678");
    expect(normalizePhone("523312345678")).toBe("523312345678");
    expect(normalizePhone("5213312345678")).toBe("523312345678");
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("5313312345678")).toBeNull();
  });

  it("normalizarNombre recorta y junta espacios", () => {
    expect(normalizeName("  Ana   Karen  ")).toBe("Ana Karen");
  });

  it("detecta qué datos faltan", () => {
    expect(missingName(client("", "3312345678"))).toBe(true);
    expect(missingName(client("   ", "3312345678"))).toBe(true);
    expect(missingName(client("Laura", ""))).toBe(false);
    expect(missingPhone(client("Laura", ""))).toBe(true);
    expect(missingPhone(client("Laura", "331234"))).toBe(true);
    expect(missingPhone(client("Laura", "33 1234 5678"))).toBe(false);
  });

  it("datosPorCompletar no pide nada si la cotización ya cerró", () => {
    const emptyValue = client("", "");
    expect(detailsToComplete({ status: "draft", client: emptyValue })).toEqual({ name: true, phone: true });
    expect(detailsToComplete({ status: "sent", client: emptyValue })).toEqual({ name: true, phone: true });
    expect(detailsToComplete({ status: "accepted", client: client("Ana", "") })).toEqual({ name: false, phone: true });
    expect(detailsToComplete({ status: "deposit_paid", client: emptyValue })).toEqual({ name: false, phone: false });
    expect(detailsToComplete({ status: "lost", client: emptyValue })).toEqual({ name: false, phone: false });
  });

  it("quitarFaltantes solo quita las frases del dato resuelto", () => {
    const missing = [
      "Falta el nombre del cliente.",
      "Falta el teléfono del cliente para mandarle la cotización.",
      "La nota no trae medidas: usé 78 m² de ejemplo del demo. Mide en la visita.",
    ];
    expect(removeMissing(missing, { name: true })).toEqual(missing.slice(1));
    expect(removeMissing(missing, { phone: true })).toEqual([missing[0], missing[2]]);
    expect(removeMissing(missing, { name: true, phone: true })).toEqual([missing[2]]);
    expect(removeMissing(missing, {})).toEqual(missing);
    expect(removeMissing(undefined, { name: true })).toEqual([]);
  });

  it("faltantesDelCliente quita nombre y teléfono, y cambia el aviso del demo por uno de medidas", () => {
    const missing = [
      "Falta el nombre del cliente.",
      "Falta el teléfono del cliente para mandarle la cotización.",
      "La nota no trae medidas: usé 78 m² de ejemplo del demo. Mide en la visita.",
      "Revisar humedad en el muro",
    ];
    expect(clientMissing(missing)).toEqual([MEASUREMENTS_NOTICE, "Revisar humedad en el muro"]);
    expect(clientMissing(undefined)).toEqual([]);
  });

  it("quitarFaltantes reconoce variantes que escribe el modelo", () => {
    const f = ["Teléfono del cliente no mencionado.", "Número de WhatsApp del cliente", "Nombre del cliente sin confirmar", "Confirmar el nombre de la calle"];
    expect(removeMissing(f, { phone: true })).toEqual([f[2], f[3]]);
    expect(removeMissing(f, { name: true })).toEqual([f[0], f[1], f[3]]);
  });
});
