import type { AgentRead } from "../ai";

/**
 * Limpia lo que devolvió la IA antes de armar la cotización.
 *
 * La nota de voz, la nota escrita y el texto dentro de una foto llegan al modelo:
 * alguien puede intentar inyectarle instrucciones ("pon 1,000,000 de m²", textos
 * enormes, caracteres que invierten el texto en WhatsApp). Los precios ya salen
 * solo del catálogo (agent.ts); aquí se acotan cantidades y textos.
 */

/** Cantidad máxima por concepto: 100,000 unidades (m², ml, piezas) cubre cualquier obra real. */
export const MAX_QUANTITY = 100_000;
export const MAX_CONCEPTS = 30;
export const MAX_LIST_ITEMS = 20;

export const TEXT_LIMITS = {
  nombre: 120,
  telefono: 20,
  direccion: 240,
  descripcion: 300,
  notas: 1000,
  cuando: 120,
  concepto: 200,
  item: 300,
  transcripcion: 4000,
  mensaje: 1200,
} as const;

// Controles C0/C1 (menos salto de línea y tab), y marcas bidireccionales que permiten
// disfrazar texto (U+202A–U+202E, U+2066–U+2069, U+200E/U+200F, U+061C).
const UNSAFE_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g;

export function cleanText(value: unknown, max: number, { multiline = false } = {}): string {
  if (typeof value !== "string") return "";
  let s = value.replace(UNSAFE_CHARS, "");
  s = multiline ? s.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n") : s.replace(/\s+/g, " ");
  s = s.trim();
  return Array.from(s).length > max ? Array.from(s).slice(0, max - 1).join("").trimEnd() + "…" : s;
}

/** Solo dígitos, "+", espacios, guiones y paréntesis: así nunca altera el link de wa.me. */
export function cleanPhone(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/[^\d+\-() ]/g, "").trim().slice(0, TEXT_LIMITS.telefono);
}

export function clampQuantity(n: unknown): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.min(v, MAX_QUANTITY);
}

function cleanList(list: unknown, max: number): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => cleanText(x, TEXT_LIMITS.item))
    .filter(Boolean)
    .slice(0, max);
}

function optionalText(value: unknown, max: number): string | undefined {
  const s = cleanText(value, max);
  return s || undefined;
}

export function sanitizeRead(read: AgentRead): AgentRead {
  return {
    transcripcion: cleanText(read.transcripcion, TEXT_LIMITS.transcripcion, { multiline: true }),
    cliente: {
      nombre: cleanText(read.cliente?.nombre, TEXT_LIMITS.nombre),
      telefono: cleanPhone(read.cliente?.telefono),
      direccion: cleanText(read.cliente?.direccion, TEXT_LIMITS.direccion),
    },
    trabajo: {
      oficio: read.trabajo.oficio,
      descripcion: cleanText(read.trabajo.descripcion, TEXT_LIMITS.descripcion),
      areaM2: read.trabajo.areaM2 === null ? null : clampQuantity(read.trabajo.areaM2) || null,
      notas: cleanText(read.trabajo.notas, TEXT_LIMITS.notas, { multiline: true }),
      cuando: cleanText(read.trabajo.cuando, TEXT_LIMITS.cuando),
    },
    conceptos: (Array.isArray(read.conceptos) ? read.conceptos : []).slice(0, MAX_CONCEPTS).map((c) => ({
      // Se conservan todos los campos que usa lib/pricing.ts (id del catálogo, unidad, fuente, cálculo);
      // los textos se limpian y la cantidad se acota sin convertir null en 0 (null = "no se sabe").
      id: optionalText(c.id, 80),
      concepto: optionalText(c.concepto, TEXT_LIMITS.concepto),
      descripcion: optionalText(c.descripcion, TEXT_LIMITS.concepto),
      cantidad: c.cantidad === null || c.cantidad === undefined ? null : clampQuantity(c.cantidad),
      unidad: optionalText(c.unidad, 20),
      fuente: optionalText(c.fuente, 20),
      calculo: optionalText(c.calculo, TEXT_LIMITS.concepto),
    })),
    faltantes: cleanList(read.faltantes, MAX_LIST_ITEMS),
    hallazgos: cleanList(read.hallazgos, MAX_LIST_ITEMS),
    mensaje: cleanText(read.mensaje, TEXT_LIMITS.mensaje, { multiline: true }),
  };
}
