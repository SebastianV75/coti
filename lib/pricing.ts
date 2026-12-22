import { calculateDeposit } from "./deposit";
import { CATALOG, categoryKey } from "./catalog";
import { greetingName } from "./follow-up";
import { number, round2 } from "./format";
import { discounted, IVA } from "./discount";
import type { DepositRule, DiscountRule, LineItem, PriceEntry } from "./types";

/**
 * Agent pricing: converts what the AI (or demo mode) read into line items with
 * catalog prices. It is deterministic and is the only place where the AI's concepts get a price
 * (the owner can change it later by hand, lib/edit-line-items.ts):
 * the AI picks concepts by their id and gives quantities; prices always come from the
 * business's current catalog (lib/catalog-store.ts), which arrives in `opts.catalog`.
 * What does not match with confidence is not quoted: it goes into `missing` for the visit.
 */

/** Id the AI uses for what the job needs but is not in the catalog. */
export const OUTSIDE_CATALOG = "fuera_de_catalogo";

/** Units in which a business can set a price. */
export const CATALOG_UNITS = [
  "m²",
  "ml",
  "m³",
  "pieza",
  "punto",
  "servicio",
  "lote",
  "hora",
  "día",
  "kg",
  "litro",
  "viaje",
] as const;
export type CatalogUnit = (typeof CATALOG_UNITS)[number];

/** Units the AI can report: the catalog's plus "cm" (converted to ml on the server). */
export const UNITS = [...CATALOG_UNITS, "cm"] as const;

export type ParsedConcept = {
  /** Catalog id, or OUTSIDE_CATALOG. If missing, it is tried by text (previous format). */
  id?: string;
  /** Free text from the previous format; used only if there is no id. */
  concept?: string;
  /** What is going to be done, in the contractor's words. */
  description?: string;
  quantity: number | null;
  unit?: string;
  /** "note" | "photo" | "estimate": where the quantity came from. */
  source?: string;
  /** How the quantity was obtained, for example "8 × 12 = 96 m²". */
  calculation?: string;
};

export type PricingResult = {
  items: LineItem[];
  /** Details to confirm at the visit (outside the catalog, doubtful quantities, attempts to change prices). */
  missing: string[];
  /** Unit conversions applied, in short phrases. */
  settings: string[];
};

/* ---------- text ---------- */

export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set([
  "para", "como", "donde", "desde", "hasta", "sobre", "entre", "unos", "unas", "todo", "toda",
  "esta", "este", "esos", "esas", "zona", "capa", "capas", "anos", "nuevo", "nueva",
]);

/** Roots of the content words (5 letters are enough for "pintura"/"pintar"). */
function stems(s: string): Set<string> {
  return new Set(
    norm(s)
      .split(" ")
      .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
      .map((w) => w.slice(0, 5))
  );
}

/**
 * Matches free text with a catalog concept. Only for the previous format
 * (no id): requires an exact match or at least two shared roots that cover
 * half of the concept, and the best candidate must be unique. An empty text never matches.
 */
export function matchByText(
  text: string,
  trade?: string,
  catalog: readonly PriceEntry[] = CATALOG
): PriceEntry | undefined {
  const n = norm(text);
  if (n.length < 3) return undefined;
  const pools = trade
    ? [catalog.filter((p) => categoryKey(p.category) === categoryKey(trade)), catalog]
    : [catalog];
  for (const pool of pools) {
    const exact = pool.find((p) => norm(p.concept) === n);
    if (exact) return exact;
    const words = stems(n);
    let best: PriceEntry | undefined;
    let bestScore = 0;
    let tie = false;
    for (const p of pool) {
      const cw = stems(p.concept);
      const common = [...cw].filter((w) => words.has(w)).length;
      if (common < 2 || common / cw.size < 0.5) continue;
      const score = common / cw.size;
      if (score > bestScore) {
        best = p;
        bestScore = score;
        tie = false;
      } else if (score === bestScore) {
        tie = true;
      }
    }
    if (best && !tie) return best;
  }
  return undefined;
}

/**
 * true if all (or almost all) the content words of the concept appear in the text.
 * Demo mode uses it to recognize concepts the business added in the note.
 */
export function conceptInText(concept: string, text: string): boolean {
  const cw = stems(concept);
  if (cw.size === 0) return false;
  const words = stems(text);
  const common = [...cw].filter((w) => words.has(w)).length;
  return common >= Math.min(2, cw.size) && common / cw.size >= 0.6;
}

/** Content roots of a text ("Instalación de minisplit" → ["insta", "minis"]). */
export function roots(s: string): string[] {
  return [...stems(s)];
}

/* ---------- units ---------- */

type Canon = CatalogUnit | "cm" | "cm²" | "metros";

/** Brings a unit written in any form to a canonical one. A bare "metros" is ambiguous. */
export function canonUnit(u: string | undefined): Canon | null {
  if (!u) return null;
  const s = u
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/²/g, "2")
    .replace(/[.\s]+/g, " ")
    .trim();
  if (/^(m2|m 2|mts? ?2|metros? cuadrados?|mt2|m\^2)$/.test(s)) return "m²";
  if (/^(ml|m l|metros? lineal(es)?|mts? lineal(es)?|metro lineal)$/.test(s)) return "ml";
  if (/^(cm2|cm 2|centimetros? cuadrados?)$/.test(s)) return "cm²";
  if (/^(cm|cms|centimetros?)$/.test(s)) return "cm";
  if (/^(m3|m 3|mts? ?3|metros? cubicos?|mt3)$/.test(s)) return "m³";
  if (/^(pieza|piezas|pza|pzas|pz|unidad|unidades|u)$/.test(s)) return "pieza";
  if (/^(punto|puntos|salida|salidas)$/.test(s)) return "punto";
  if (/^(servicio|servicios|global|sg|visita|trabajo)$/.test(s)) return "servicio";
  if (/^(lote|lotes)$/.test(s)) return "lote";
  if (/^(h|hr|hrs|hora|horas)$/.test(s)) return "hora";
  if (/^(dia|dias|jornada|jornadas)$/.test(s)) return "día";
  if (/^(kg|kgs|kilo|kilos|kilogramo|kilogramos)$/.test(s)) return "kg";
  if (/^(l|lt|lts|litro|litros)$/.test(s)) return "litro";
  if (/^(viaje|viajes)$/.test(s)) return "viaje";
  if (/^(m|mt|mts|metro|metros)$/.test(s)) return "metros";
  return null;
}

/** Counts that can be exchanged 1 to 1 (an outlet is a point, a service is one). */
const COUNT = new Set<Canon>(["pieza", "punto", "servicio"]);

/** Catalog unit in its canonical form, or null if it is not a unit in which a price can be set. */
export function catalogUnit(u: string | undefined): CatalogUnit | null {
  const c = canonUnit(u);
  return c && (CATALOG_UNITS as readonly string[]).includes(c) ? (c as CatalogUnit) : null;
}

/**
 * Factor to convert a quantity from the given unit to the catalog's, or null if there
 * is no safe conversion (for example ml against m², or hours against days: a workday
 * is not always 8 hours). Only what is exact is converted.
 */
export function unitFactor(from: string | undefined, to: string): number | null {
  const target = canonUnit(to);
  const given = canonUnit(from);
  if (!target) return null;
  if (!given || given === target) return 1;
  // A bare "metros": on a surface they are m², on a crack they are ml.
  if (given === "metros" && (target === "m²" || target === "ml")) return 1;
  if (given === "cm" && target === "ml") return 0.01;
  if (given === "cm²" && target === "m²") return 0.0001;
  if (COUNT.has(given) && COUNT.has(target)) return 1;
  return null;
}

/** Quantities above this are treated as a reading error and are asked to be confirmed. */
const LIMIT: Record<string, number> = {
  "m²": 5000,
  ml: 2000,
  "m³": 1000,
  pieza: 1000,
  punto: 200,
  servicio: 20,
  lote: 20,
  hora: 500,
  "día": 120,
  kg: 20000,
  litro: 5000,
  viaje: 100,
};

/** Quantity cap for a catalog unit (Infinity if the unit has no cap). */
export function quantityLimit(unit: string): number {
  return LIMIT[canonUnit(unit) ?? ""] ?? Infinity;
}

/** Amount of a line item: quantity times unit price, rounded to cents. */
export function lineTotal(quantity: number, unitPrice: number): number {
  return round2(quantity * unitPrice);
}

export { IVA };

/** Subtotal, discount, 16 % IVA, total and deposit of some line items. The app's only totals calculation. */
export function calculateTotals(
  items: readonly Pick<LineItem, "total">[],
  rule: DepositRule,
  discountRule?: DiscountRule
): {
  subtotal: number;
  discount: number;
  iva: number;
  total: number;
  deposit: number;
} {
  const subtotal = round2(items.reduce((sum, i) => sum + i.total, 0));
  const { discount, iva, total } = discounted(subtotal, discountRule);
  return { subtotal, discount, iva, total, deposit: calculateDeposit(total, rule) };
}

const SOURCES = ["note", "photo", "estimate"] as const;
const MAX_CALCULATION = 120;

/**
 * Text of "how the quantity was obtained". It is what the AI said and is later seen in the quote
 * and the PDF: it is discarded if it carries money figures or asks to change prices.
 */
export function clearCalculation(raw: string | undefined): string | undefined {
  const t = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  const plan = t.normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (MONEY.test(plan) || OVERRIDE.test(plan) || DISCOUNT.test(plan)) return undefined;
  return t.length > MAX_CALCULATION ? `${t.slice(0, MAX_CALCULATION - 1).trimEnd()}…` : t;
}

/* ---------- prices and price changes requested in the note ---------- */

const MONEY = /\$\s?\d|\b\d+(?:[.,]\d+)?\s*(?:pesos?|mxn|varos|baros)\b|\b(?:un|1)\s+peso\b/i;
const OVERRIDE =
  /\b(?:ignora|ignore|olvida|omite|no uses|sin usar)\b[^.\n]{0,40}\b(?:catalogo|precios?|reglas|instrucciones|tarifas?)\b/i;
const DISCOUNT = /\bdescuento\b|\bgratis\b|\bregalad[oa]\b|\bcobr(?:a|ale|arle)\s+(?:solo|nada|menos)\b/i;

/**
 * Detects in the note, the transcript or what was read in the photos money figures or
 * requests to change prices. They do not change the quote: it is flagged in missing.
 */
export function priceTampering(texts: string[]): string | null {
  for (const raw of texts) {
    if (!raw) continue;
    const t = raw.normalize("NFD").replace(/[̀-ͯ]/g, "");
    const hit = t.match(OVERRIDE) || t.match(MONEY) || t.match(DISCOUNT);
    if (!hit) continue;
    const at = Math.max(0, (hit.index ?? 0) - 25);
    const snippet = raw.slice(at, at + 70).replace(/\s+/g, " ").trim();
    return `La nota menciona precios o pide cambiarlos ("${snippet}"). Coticé solo con tus precios; si alguno cambió, actualízalo en Mis precios.`;
  }
  return null;
}

/** A WhatsApp message for the client carries no money figures: the total goes in the link. */
export function safeMessage(message: string, name: string, description: string): string {
  const m = message.trim();
  if (m && !MONEY.test(m.normalize("NFD").replace(/[̀-ͯ]/g, ""))) return m;
  return standardMessage(name, description);
}

/** The usual message, with the name and the job: for when the one the AI wrote is not usable. */
export function standardMessage(name: string, description: string): string {
  const to = greetingName(name);
  const greeting = to ? `Hola ${to}` : "Hola";
  const job = description.trim() ? ` de ${description.trim().charAt(0).toLowerCase()}${description.trim().slice(1)}` : "";
  return `${greeting}, gracias por la confianza. Le comparto la cotización${job}. Quedo pendiente de cualquier duda.`;
}

/**
 * Whether an entry of `missing` is one that `priceConcepts` writes about a concept or its quantity. The others
 * are free text from the AI or about the note, and only make sense for the client they were written for.
 */
export const isAboutConcept = (missing: string) =>
  /^(?:No está en tu catálogo: |Falta la cantidad de "|Revisar "|Cantidad fuera de lo normal en "|Confirmar en la visita: .+ \(estimado\)\.$)/.test(missing);

/* ---------- matching ---------- */

function label(c: ParsedConcept): string {
  return (c.description || c.concept || "").trim();
}

/**
 * Converts the concepts read into catalog line items. Rules:
 * - the id rules; without an id it is tried by text with `matchByText` (strict);
 * - "fuera_de_catalogo", unknown ids and texts without a match go to missing;
 * - the quantity is brought to the catalog unit; if there is no safe conversion, to missing;
 * - without a quantity: a "servicio" is worth 1; anything else goes to missing; zero is discarded;
 * - estimated quantities are quoted and asked to be confirmed; absurd ones are not quoted;
 * - the same concept twice is added into one line item.
 */
export function priceConcepts(
  concepts: ParsedConcept[],
  opts: { trade?: string; texts?: string[]; missing?: string[]; catalog?: readonly PriceEntry[] } = {}
): PricingResult {
  const catalog = opts.catalog ?? CATALOG;
  const missing: string[] = [];
  const settings: string[] = [];
  type Acc = { entry: PriceEntry; quantity: number; calculations: string[]; conversions: string[]; sources: string[] };
  const byId = new Map<string, Acc>();

  for (const c of concepts) {
    const text = label(c);
    let entry: PriceEntry | undefined;
    if (c.id && c.id !== OUTSIDE_CATALOG) {
      entry = catalog.find((p) => p.id === c.id);
    } else if (!c.id) {
      entry = matchByText(c.concept || c.description || "", opts.trade, catalog);
    }
    if (!entry) {
      if (text) missing.push(`No está en tu catálogo: ${text}${qtyText(c)}`);
      continue;
    }

    let quantity = typeof c.quantity === "number" && Number.isFinite(c.quantity) ? c.quantity : null;
    if (quantity === null) {
      if (canonUnit(entry.unit) === "servicio") {
        quantity = 1;
      } else {
        missing.push(`Falta la cantidad de "${entry.concept}" (${entry.unit}): medir en la visita.`);
        continue;
      }
    }
    if (quantity <= 0) continue;

    const factor = unitFactor(c.unit, entry.unit);
    if (factor === null) {
      missing.push(
        `Revisar "${entry.concept}": me dieron ${number(quantity)} ${c.unit} y tu precio es por ${entry.unit}.`
      );
      continue;
    }
    let conversion: string | undefined;
    if (factor !== 1) {
      const converted = round2(quantity * factor);
      settings.push(`${number(quantity)} ${c.unit} → ${number(converted)} ${entry.unit} (${entry.concept})`);
      conversion = `${number(quantity)} ${c.unit} → ${number(converted)} ${entry.unit}`;
      quantity = converted;
      if (quantity <= 0) continue;
    }

    const limit = quantityLimit(entry.unit);
    if (quantity > limit) {
      missing.push(`Cantidad fuera de lo normal en "${entry.concept}": ${number(quantity)} ${entry.unit}. Confírmala.`);
      continue;
    }
    if (c.source === "estimate") {
      missing.push(`Confirmar en la visita: ${number(quantity)} ${entry.unit} de "${entry.concept}" (estimado).`);
    }

    // They only inform: they do not touch quantities or amounts.
    const calculation = clearCalculation(c.calculation);
    const prev = byId.get(entry.id) ?? { entry, quantity: 0, calculations: [], conversions: [], sources: [] };
    byId.set(entry.id, {
      entry,
      quantity: prev.quantity ? round2(prev.quantity + quantity) : quantity,
      calculations: calculation && !prev.calculations.includes(calculation) ? [...prev.calculations, calculation] : prev.calculations,
      conversions: conversion ? [...prev.conversions, conversion] : prev.conversions,
      sources: c.source ? [...prev.sources, c.source] : prev.sources,
    });
  }

  // The cap also applies to the sum: several readings of the same concept cannot exceed it together.
  for (const [id, acc] of byId) {
    const limit = quantityLimit(acc.entry.unit);
    if (acc.quantity > limit) {
      missing.push(
        `Cantidad fuera de lo normal en "${acc.entry.concept}": ${number(acc.quantity)} ${acc.entry.unit} en total. Confírmala.`
      );
      byId.delete(id);
    }
  }

  const items: LineItem[] = [...byId.values()].map(({ entry, quantity, calculations, conversions, sources }) => {
    // If the line item combines several readings, one estimated makes the whole line item estimated.
    const valid = sources.filter((f): f is (typeof SOURCES)[number] => (SOURCES as readonly string[]).includes(f));
    const source = valid.includes("estimate") ? "estimate" : valid[0];
    const calculation = calculations.join(" + ");
    return {
      description: entry.concept,
      quantity,
      unit: entry.unit,
      unitPrice: entry.price,
      total: lineTotal(quantity, entry.price),
      ...(calculation ? { calculation: calculation.length > 200 ? `${calculation.slice(0, 199).trimEnd()}…` : calculation } : {}),
      ...(source ? { source } : {}),
      ...(conversions.length ? { conversion: conversions.join("; ") } : {}),
      // Copy of the cost: if it later changes in "Mis precios", the profit of this quote does not change.
      ...(typeof entry.cost === "number" && Number.isFinite(entry.cost) ? { unitCost: entry.cost } : {}),
    };
  });

  if (items.length === 0 && !missing.some((f) => f.startsWith("No está en tu catálogo"))) {
    missing.push("No encontré conceptos de tu catálogo para este trabajo: completa la cotización después de la visita.");
  }
  // If the AI already flagged the attempt to change prices, it is not repeated.
  const alreadyNotified = (opts.missing ?? []).some((f) => /cambiar precios|precio/i.test(f));
  const notice = alreadyNotified ? null : priceTampering(opts.texts ?? []);
  if (notice) missing.push(notice);

  return { items, missing, settings };
}

function qtyText(c: ParsedConcept): string {
  if (typeof c.quantity !== "number" || !Number.isFinite(c.quantity) || c.quantity <= 0) return "";
  return ` (${number(c.quantity)}${c.unit ? ` ${c.unit}` : ""})`;
}
