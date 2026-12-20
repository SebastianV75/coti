import { calculateDeposit } from "./anticipo";
import { CATALOG, categoryKey } from "./catalog";
import { number, round2 } from "./format";
import type { DepositRule, LineItem, PriceEntry } from "./types";

/**
 * Precios del agente: convierte lo que leyó la IA (o el modo demo) en partidas con
 * precios del catálogo. Es determinista y es el único lugar donde se asignan precios:
 * la IA elige conceptos por su id y da cantidades; los precios salen siempre del catálogo
 * vigente del negocio (lib/catalog-store.ts), que llega en `opts.catalog`.
 * Lo que no calza con confianza no se cotiza: queda en `faltantes` para la visita.
 */

/** Id que usa la IA para lo que el trabajo necesita pero no está en el catálogo. */
export const OUTSIDE_CATALOG = "fuera_de_catalogo";

/** Unidades en las que un negocio puede poner precio. */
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

/** Unidades que la IA puede reportar: las del catálogo más "cm" (se convierte a ml en el servidor). */
export const UNITS = [...CATALOG_UNITS, "cm"] as const;

export type ParsedConcept = {
  /** Id del catálogo, o FUERA_DE_CATALOGO. Si falta, se intenta por texto (formato anterior). */
  id?: string;
  /** Texto libre del formato anterior; se usa solo si no hay id. */
  concept?: string;
  /** Qué se va a hacer, en palabras del contratista. */
  description?: string;
  quantity: number | null;
  unit?: string;
  /** "note" | "photo" | "estimate": de dónde salió la cantidad. */
  source?: string;
  /** Cómo se obtuvo la cantidad, por ejemplo "8 × 12 = 96 m²". */
  calculation?: string;
};

export type PricingResult = {
  items: LineItem[];
  /** Datos por confirmar en la visita (fuera de catálogo, cantidades dudosas, intentos de cambiar precios). */
  missing: string[];
  /** Conversiones de unidades aplicadas, en frases cortas. */
  settings: string[];
};

/* ---------- texto ---------- */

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

/** Raíces de las palabras con contenido (5 letras bastan para "pintura"/"pintar"). */
function stems(s: string): Set<string> {
  return new Set(
    norm(s)
      .split(" ")
      .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
      .map((w) => w.slice(0, 5))
  );
}

/**
 * Empareja texto libre con un concepto del catálogo. Solo para el formato anterior
 * (sin id): exige coincidencia exacta o al menos dos raíces en común que cubran la
 * mitad del concepto, y que el mejor candidato sea único. Un texto vacío nunca calza.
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
 * true si todas (o casi todas) las palabras con contenido del concepto aparecen en el texto.
 * Lo usa el modo demo para reconocer en la nota conceptos que agregó el negocio.
 */
export function conceptInText(concept: string, text: string): boolean {
  const cw = stems(concept);
  if (cw.size === 0) return false;
  const words = stems(text);
  const common = [...cw].filter((w) => words.has(w)).length;
  return common >= Math.min(2, cw.size) && common / cw.size >= 0.6;
}

/** Raíces con contenido de un texto ("Instalación de minisplit" → ["insta", "minis"]). */
export function roots(s: string): string[] {
  return [...stems(s)];
}

/* ---------- unidades ---------- */

type Canon = CatalogUnit | "cm" | "cm²" | "metros";

/** Lleva una unidad escrita de cualquier forma a una canónica. "metros" a secas es ambiguo. */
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

/** Conteos que se pueden intercambiar 1 a 1 (una salida es un punto, un servicio es uno). */
const COUNT = new Set<Canon>(["pieza", "punto", "servicio"]);

/** Unidad del catálogo en su forma canónica, o null si no es una unidad en la que se pueda poner precio. */
export function catalogUnit(u: string | undefined): CatalogUnit | null {
  const c = canonUnit(u);
  return c && (CATALOG_UNITS as readonly string[]).includes(c) ? (c as CatalogUnit) : null;
}

/**
 * Factor para pasar una cantidad de la unidad dada a la del catálogo, o null si no
 * hay conversión segura (por ejemplo ml contra m², u horas contra días: una jornada
 * no siempre son 8 horas). Solo se convierte lo que es exacto.
 */
export function unitFactor(from: string | undefined, to: string): number | null {
  const target = canonUnit(to);
  const given = canonUnit(from);
  if (!target) return null;
  if (!given || given === target) return 1;
  // "metros" a secas: en una superficie son m², en una grieta son ml.
  if (given === "metros" && (target === "m²" || target === "ml")) return 1;
  if (given === "cm" && target === "ml") return 0.01;
  if (given === "cm²" && target === "m²") return 0.0001;
  if (COUNT.has(given) && COUNT.has(target)) return 1;
  return null;
}

/** Cantidades por encima de esto se tratan como error de lectura y se piden confirmar. */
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

/** Tope de cantidad para una unidad del catálogo (Infinity si la unidad no tiene tope). */
export function quantityLimit(unit: string): number {
  return LIMIT[canonUnit(unit) ?? ""] ?? Infinity;
}

/** Importe de una partida: cantidad por precio unitario, a centavos. */
export function lineTotal(quantity: number, unitPrice: number): number {
  return round2(quantity * unitPrice);
}

export const IVA = 0.16;

/** Subtotal, IVA 16 %, total y anticipo de unas partidas. La única cuenta de totales de la app. */
export function calculateTotals(items: readonly Pick<LineItem, "total">[], rule: DepositRule): {
  subtotal: number;
  iva: number;
  total: number;
  deposit: number;
} {
  const subtotal = round2(items.reduce((sum, i) => sum + i.total, 0));
  const iva = round2(subtotal * IVA);
  const total = round2(subtotal + iva);
  return { subtotal, iva, total, deposit: calculateDeposit(total, rule) };
}

const SOURCES = ["note", "photo", "estimate"] as const;
const MAX_CALCULATION = 120;

/**
 * Texto de "cómo se obtuvo la cantidad". Es lo que dijo la IA y luego se ve en la cotización
 * y el PDF: se descarta si trae cifras de dinero o pide cambiar precios.
 */
export function clearCalculation(raw: string | undefined): string | undefined {
  const t = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  const plan = t.normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (MONEY.test(plan) || OVERRIDE.test(plan) || DISCOUNT.test(plan)) return undefined;
  return t.length > MAX_CALCULATION ? `${t.slice(0, MAX_CALCULATION - 1).trimEnd()}…` : t;
}

/* ---------- precios y cambios de precio pedidos en la nota ---------- */

const MONEY = /\$\s?\d|\b\d+(?:[.,]\d+)?\s*(?:pesos?|mxn|varos|baros)\b|\b(?:un|1)\s+peso\b/i;
const OVERRIDE =
  /\b(?:ignora|ignore|olvida|omite|no uses|sin usar)\b[^.\n]{0,40}\b(?:catalogo|precios?|reglas|instrucciones|tarifas?)\b/i;
const DISCOUNT = /\bdescuento\b|\bgratis\b|\bregalad[oa]\b|\bcobr(?:a|ale|arle)\s+(?:solo|nada|menos)\b/i;

/**
 * Detecta en la nota, la transcripción o lo leído en las fotos cifras de dinero o
 * pedidos de cambiar precios. No cambian la cotización: se avisa en faltantes.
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

/** Un WhatsApp para el cliente no lleva cifras de dinero: el total va en el link. */
export function safeMessage(message: string, name: string, description: string): string {
  const m = message.trim();
  if (m && !MONEY.test(m.normalize("NFD").replace(/[̀-ͯ]/g, ""))) return m;
  return standardMessage(name, description);
}

/** El mensaje de siempre, con el nombre y el trabajo: para cuando no sirve el que redactó la IA. */
export function standardMessage(name: string, description: string): string {
  const hello = name.trim() ? `Hola ${name.trim().split(" ")[0]}` : "Hola";
  const job = description.trim() ? ` de ${description.trim().charAt(0).toLowerCase()}${description.trim().slice(1)}` : "";
  return `${hello}, gracias por la confianza. Le comparto la cotización${job}. Quedo pendiente de cualquier duda.`;
}

/* ---------- emparejamiento ---------- */

function label(c: ParsedConcept): string {
  return (c.description || c.concept || "").trim();
}

/**
 * Convierte los conceptos leídos en partidas del catálogo. Reglas:
 * - el id manda; sin id se intenta por texto con `matchByText` (estricto);
 * - "fuera_de_catalogo", ids desconocidos y textos sin calce van a faltantes;
 * - la cantidad se lleva a la unidad del catálogo; si no hay conversión segura, a faltantes;
 * - sin cantidad: un "servicio" vale 1; lo demás va a faltantes; cero se descarta;
 * - cantidades estimadas se cotizan y se piden confirmar; las absurdas no se cotizan;
 * - el mismo concepto dos veces se suma en una partida.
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

    // Solo informan: no tocan cantidades ni montos.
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

  // El tope también aplica a la suma: varias lecturas del mismo concepto no lo pueden rebasar juntas.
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
    // Si la partida junta varias lecturas, una estimada hace estimada a toda la partida.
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
      // Copia del costo: si luego cambia en Mis precios, la ganancia de esta cotización no se mueve.
      ...(typeof entry.cost === "number" && Number.isFinite(entry.cost) ? { unitCost: entry.cost } : {}),
    };
  });

  if (items.length === 0 && !missing.some((f) => f.startsWith("No está en tu catálogo"))) {
    missing.push("No encontré conceptos de tu catálogo para este trabajo: completa la cotización después de la visita.");
  }
  // Si la IA ya avisó del intento de cambiar precios, no se repite.
  const alreadyNotified = (opts.missing ?? []).some((f) => /cambiar precios|precio/i.test(f));
  const notice = alreadyNotified ? null : priceTampering(opts.texts ?? []);
  if (notice) missing.push(notice);

  return { items, missing, settings };
}

function qtyText(c: ParsedConcept): string {
  if (typeof c.quantity !== "number" || !Number.isFinite(c.quantity) || c.quantity <= 0) return "";
  return ` (${number(c.quantity)}${c.unit ? ` ${c.unit}` : ""})`;
}
