import type { Quote } from "./types";

/**
 * Datos del cliente que Coti puede pedir cuando la nota no los trae.
 * Sin dependencias de servidor: lo usan la página, el componente y la base.
 */

/** Estados en los que ya no tiene sentido pedir datos al contratista. */
export const INCOMPLETE_STATUSES: readonly Quote["status"][] = ["deposit_paid", "lost"];

/** Nombre más largo que se guarda al completarlo o corregirlo. */
export const MAX_NAME_CHARS = 80;
/** Lo más corto que dice qué trabajo es. */
export const MIN_DESCRIPTION_CHARS = 3;

/** Teléfono mexicano de 10 dígitos, o con lada de país: 52 + 10, o 521 + 10 (formato viejo de WhatsApp). */
export function normalizePhone(raw: string): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `52${digits}`;
  if (digits.length === 12 && digits.startsWith("52")) return digits;
  if (digits.length === 13 && digits.startsWith("521")) return `52${digits.slice(3)}`;
  return null;
}

/** Nombre sin espacios sobrantes (también los internos). */
export function normalizeName(raw: string): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

export function missingName(client: Quote["client"]): boolean {
  return normalizeName(client.name) === "";
}

/** Falta si no hay un teléfono utilizable para wa.me (10 dígitos o más). */
export function missingPhone(client: Quote["client"]): boolean {
  return (client.phone ?? "").replace(/\D/g, "").length < 10;
}

/** Datos que se pueden pedir ahora: ninguno si la cotización ya cerró o no falta nada. */
export function detailsToComplete(quote: Pick<Quote, "status" | "client">): { name: boolean; phone: boolean } {
  if (INCOMPLETE_STATUSES.includes(quote.status)) return { name: false, phone: false };
  return { name: missingName(quote.client), phone: missingPhone(quote.client) };
}

const plan = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const IS_MISSING_NAME = (f: string) => {
  const t = plan(f);
  return t.includes("cliente") && t.includes("nombre");
};

const IS_MISSING_PHONE = (f: string) => {
  const t = plan(f);
  return t.includes("cliente") && /telefono|celular|whatsapp|numero/.test(t);
};

/**
 * Cierre de los avisos que escribe el modo demo (lib/demo.ts), por ejemplo el área de ejemplo
 * que usó: son para el dueño, no para su cliente. Las cotizaciones guardadas llevan este texto.
 */
export const DEMO_MARK = "de ejemplo del demo";

/** Quita de `faltantes` las frases que hablaban del dato que ya se completó. */
export function removeMissing(
  missing: string[] | undefined,
  resolved: { name?: boolean; phone?: boolean }
): string[] {
  return (missing ?? []).filter((f) => {
    if (resolved.name && IS_MISSING_NAME(f)) return false;
    if (resolved.phone && IS_MISSING_PHONE(f)) return false;
    return true;
  });
}

/** Lo que ve el cliente en lugar del aviso del demo: el área de ejemplo sí entra en el precio. */
export const MEASUREMENTS_NOTICE = "Las medidas se confirman en la visita.";

/**
 * Lo que ve el cliente en "Por confirmar en la visita" (su página y el PDF): sin nombre ni
 * teléfono, que el dueño completa en la app. El aviso del modo demo queda para el dueño; el
 * cliente ve que las medidas se confirman en la visita.
 */
export function clientMissing(missing: string[] | undefined): string[] {
  return removeMissing(missing, { name: true, phone: true }).map((f) =>
    f.includes(DEMO_MARK) ? MEASUREMENTS_NOTICE : f
  );
}
