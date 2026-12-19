import type { Quote } from "./types";

/**
 * Datos del cliente que Coti puede pedir cuando la nota no los trae.
 * Sin dependencias de servidor: lo usan la página, el componente y la base.
 */

/** Estados en los que ya no tiene sentido pedir datos al contratista. */
export const ESTADOS_SIN_COMPLETAR: readonly Quote["status"][] = ["anticipo_pagado", "perdida"];

/** Nombre más largo que se guarda al completarlo o corregirlo. */
export const MAX_NOMBRE_CHARS = 80;
/** Lo más corto que dice qué trabajo es. */
export const MIN_DESCRIPCION_CHARS = 3;

/** Teléfono mexicano de 10 dígitos, o con lada de país: 52 + 10, o 521 + 10 (formato viejo de WhatsApp). */
export function normalizarTelefono(raw: string): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `52${digits}`;
  if (digits.length === 12 && digits.startsWith("52")) return digits;
  if (digits.length === 13 && digits.startsWith("521")) return `52${digits.slice(3)}`;
  return null;
}

/** Nombre sin espacios sobrantes (también los internos). */
export function normalizarNombre(raw: string): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

export function faltaNombre(cliente: Quote["cliente"]): boolean {
  return normalizarNombre(cliente.nombre) === "";
}

/** Falta si no hay un teléfono utilizable para wa.me (10 dígitos o más). */
export function faltaTelefono(cliente: Quote["cliente"]): boolean {
  return (cliente.telefono ?? "").replace(/\D/g, "").length < 10;
}

/** Datos que se pueden pedir ahora: ninguno si la cotización ya cerró o no falta nada. */
export function datosPorCompletar(quote: Pick<Quote, "status" | "cliente">): { nombre: boolean; telefono: boolean } {
  if (ESTADOS_SIN_COMPLETAR.includes(quote.status)) return { nombre: false, telefono: false };
  return { nombre: faltaNombre(quote.cliente), telefono: faltaTelefono(quote.cliente) };
}

const plano = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const ES_FALTANTE_NOMBRE = (f: string) => {
  const t = plano(f);
  return t.includes("cliente") && t.includes("nombre");
};

const ES_FALTANTE_TELEFONO = (f: string) => {
  const t = plano(f);
  return t.includes("cliente") && /telefono|celular|whatsapp|numero/.test(t);
};

/**
 * Cierre de los avisos que escribe el modo demo (lib/demo.ts), por ejemplo el área de ejemplo
 * que usó: son para el dueño, no para su cliente. Las cotizaciones guardadas llevan este texto.
 */
export const MARCA_DEMO = "de ejemplo del demo";

/** Quita de `faltantes` las frases que hablaban del dato que ya se completó. */
export function quitarFaltantes(
  faltantes: string[] | undefined,
  resuelto: { nombre?: boolean; telefono?: boolean }
): string[] {
  return (faltantes ?? []).filter((f) => {
    if (resuelto.nombre && ES_FALTANTE_NOMBRE(f)) return false;
    if (resuelto.telefono && ES_FALTANTE_TELEFONO(f)) return false;
    return true;
  });
}

/** Lo que ve el cliente en lugar del aviso del demo: el área de ejemplo sí entra en el precio. */
export const AVISO_MEDIDAS = "Las medidas se confirman en la visita.";

/**
 * Lo que ve el cliente en "Por confirmar en la visita" (su página y el PDF): sin nombre ni
 * teléfono, que el dueño completa en la app. El aviso del modo demo queda para el dueño; el
 * cliente ve que las medidas se confirman en la visita.
 */
export function faltantesDelCliente(faltantes: string[] | undefined): string[] {
  return quitarFaltantes(faltantes, { nombre: true, telefono: true }).map((f) =>
    f.includes(MARCA_DEMO) ? AVISO_MEDIDAS : f
  );
}
