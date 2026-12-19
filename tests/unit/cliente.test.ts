import { describe, expect, it } from "vitest";
import {
  AVISO_MEDIDAS,
  datosPorCompletar,
  faltantesDelCliente,
  faltaNombre,
  faltaTelefono,
  normalizarNombre,
  normalizarTelefono,
  quitarFaltantes,
} from "@/lib/cliente";

const cliente = (nombre: string, telefono: string) => ({ nombre, telefono, direccion: "" });

describe("lib/cliente", () => {
  it("normalizarTelefono deja 52 + 10 dígitos o null", () => {
    expect(normalizarTelefono("33 1234 5678")).toBe("523312345678");
    expect(normalizarTelefono("(33) 1234-5678")).toBe("523312345678");
    expect(normalizarTelefono("523312345678")).toBe("523312345678");
    expect(normalizarTelefono("5213312345678")).toBe("523312345678");
    expect(normalizarTelefono("12345")).toBeNull();
    expect(normalizarTelefono("")).toBeNull();
    expect(normalizarTelefono("5313312345678")).toBeNull();
  });

  it("normalizarNombre recorta y junta espacios", () => {
    expect(normalizarNombre("  Ana   Karen  ")).toBe("Ana Karen");
  });

  it("detecta qué datos faltan", () => {
    expect(faltaNombre(cliente("", "3312345678"))).toBe(true);
    expect(faltaNombre(cliente("   ", "3312345678"))).toBe(true);
    expect(faltaNombre(cliente("Laura", ""))).toBe(false);
    expect(faltaTelefono(cliente("Laura", ""))).toBe(true);
    expect(faltaTelefono(cliente("Laura", "331234"))).toBe(true);
    expect(faltaTelefono(cliente("Laura", "33 1234 5678"))).toBe(false);
  });

  it("datosPorCompletar no pide nada si la cotización ya cerró", () => {
    const vacio = cliente("", "");
    expect(datosPorCompletar({ status: "borrador", cliente: vacio })).toEqual({ nombre: true, telefono: true });
    expect(datosPorCompletar({ status: "enviada", cliente: vacio })).toEqual({ nombre: true, telefono: true });
    expect(datosPorCompletar({ status: "aceptada", cliente: cliente("Ana", "") })).toEqual({ nombre: false, telefono: true });
    expect(datosPorCompletar({ status: "anticipo_pagado", cliente: vacio })).toEqual({ nombre: false, telefono: false });
    expect(datosPorCompletar({ status: "perdida", cliente: vacio })).toEqual({ nombre: false, telefono: false });
  });

  it("quitarFaltantes solo quita las frases del dato resuelto", () => {
    const faltantes = [
      "Falta el nombre del cliente.",
      "Falta el teléfono del cliente para mandarle la cotización.",
      "La nota no trae medidas: usé 78 m² de ejemplo del demo. Mide en la visita.",
    ];
    expect(quitarFaltantes(faltantes, { nombre: true })).toEqual(faltantes.slice(1));
    expect(quitarFaltantes(faltantes, { telefono: true })).toEqual([faltantes[0], faltantes[2]]);
    expect(quitarFaltantes(faltantes, { nombre: true, telefono: true })).toEqual([faltantes[2]]);
    expect(quitarFaltantes(faltantes, {})).toEqual(faltantes);
    expect(quitarFaltantes(undefined, { nombre: true })).toEqual([]);
  });

  it("faltantesDelCliente quita nombre y teléfono, y cambia el aviso del demo por uno de medidas", () => {
    const faltantes = [
      "Falta el nombre del cliente.",
      "Falta el teléfono del cliente para mandarle la cotización.",
      "La nota no trae medidas: usé 78 m² de ejemplo del demo. Mide en la visita.",
      "Revisar humedad en el muro",
    ];
    expect(faltantesDelCliente(faltantes)).toEqual([AVISO_MEDIDAS, "Revisar humedad en el muro"]);
    expect(faltantesDelCliente(undefined)).toEqual([]);
  });

  it("quitarFaltantes reconoce variantes que escribe el modelo", () => {
    const f = ["Teléfono del cliente no mencionado.", "Número de WhatsApp del cliente", "Nombre del cliente sin confirmar", "Confirmar el nombre de la calle"];
    expect(quitarFaltantes(f, { telefono: true })).toEqual([f[2], f[3]]);
    expect(quitarFaltantes(f, { nombre: true })).toEqual([f[0], f[1], f[3]]);
  });
});
