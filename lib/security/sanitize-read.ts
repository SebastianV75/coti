import type { AgentRead } from "../ai";

/**
 * Cleans what the AI returned before building the quote.
 *
 * The voice note, the written note and the text inside a photo reach the model:
 * someone can try to inject instructions into it ("pon 1,000,000 de m²", huge
 * texts, characters that reverse the text in WhatsApp). Prices already come
 * only from the catalog (agent.ts); here quantities and texts are bounded.
 */

/** Maximum quantity per concept: 100,000 units (m², ml, pieces) covers any real job. */
export const MAX_QUANTITY = 100_000;
export const MAX_CONCEPTS = 30;
export const MAX_LIST_ITEMS = 20;

export const TEXT_LIMITS = {
  name: 120,
  phone: 20,
  address: 240,
  description: 300,
  notes: 1000,
  timing: 120,
  concept: 200,
  item: 300,
  transcript: 4000,
  message: 1200,
} as const;

// C0/C1 controls (except line break and tab), and bidirectional marks that allow
// disguising text (U+202A–U+202E, U+2066–U+2069, U+200E/U+200F, U+061C).
const UNSAFE_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g;

export function cleanText(value: unknown, max: number, { multiline = false } = {}): string {
  if (typeof value !== "string") return "";
  let s = value.replace(UNSAFE_CHARS, "");
  s = multiline ? s.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n") : s.replace(/\s+/g, " ");
  s = s.trim();
  return Array.from(s).length > max ? Array.from(s).slice(0, max - 1).join("").trimEnd() + "…" : s;
}

/** Only digits, "+", spaces, hyphens and parentheses: so it never alters the wa.me link. */
export function cleanPhone(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/[^\d+\-() ]/g, "").trim().slice(0, TEXT_LIMITS.phone);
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
    transcript: cleanText(read.transcript, TEXT_LIMITS.transcript, { multiline: true }),
    client: {
      name: cleanText(read.client?.name, TEXT_LIMITS.name),
      phone: cleanPhone(read.client?.phone),
      address: cleanText(read.client?.address, TEXT_LIMITS.address),
    },
    job: {
      trade: read.job.trade,
      description: cleanText(read.job.description, TEXT_LIMITS.description),
      areaM2: read.job.areaM2 === null ? null : clampQuantity(read.job.areaM2) || null,
      notes: cleanText(read.job.notes, TEXT_LIMITS.notes, { multiline: true }),
      timing: cleanText(read.job.timing, TEXT_LIMITS.timing),
    },
    concepts: (Array.isArray(read.concepts) ? read.concepts : []).slice(0, MAX_CONCEPTS).map((c) => ({
      // All the fields lib/pricing.ts uses are kept (catalog id, unit, source, calculation);
      // texts are cleaned and the quantity is bounded without turning null into 0 (null = "unknown").
      id: optionalText(c.id, 80),
      concept: optionalText(c.concept, TEXT_LIMITS.concept),
      description: optionalText(c.description, TEXT_LIMITS.concept),
      quantity: c.quantity === null || c.quantity === undefined ? null : clampQuantity(c.quantity),
      unit: optionalText(c.unit, 20),
      source: optionalText(c.source, 20),
      calculation: optionalText(c.calculation, TEXT_LIMITS.concept),
    })),
    missing: cleanList(read.missing, MAX_LIST_ITEMS),
    findings: cleanList(read.findings, MAX_LIST_ITEMS),
    message: cleanText(read.message, TEXT_LIMITS.message, { multiline: true }),
  };
}
