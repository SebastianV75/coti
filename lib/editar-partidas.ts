import { AppError } from "./errors";
import { calculateTotals, quantityLimit, norm, lineTotal } from "./pricing";
import { number, round2, unitPlural } from "./format";
import type { EditedLineItem } from "./schemas";
import type { LineItem, PriceEntry, Quote } from "./types";

/**
 * El dueño corrige las partidas que armó Coti: cambia cantidades, quita partidas o agrega
 * conceptos de Mis precios. Los precios nunca vienen del navegador: lo que ya estaba conserva
 * su precio y su costo guardados; lo agregado toma los del catálogo vigente. Los totales
 * salen de `calcularTotales`, la misma cuenta que usa el agente.
 */

/** Estados en los que todavía se pueden corregir las partidas. */
export const EDITABLE_STATUSES: readonly Quote["status"][] = ["draft", "sent"];

export function editableLineItems(status: Quote["status"]): boolean {
  return EDITABLE_STATUSES.includes(status);
}

function reviewQuantity(quantity: number, description: string, unit: string): number {
  const c = round2(quantity);
  const limit = quantityLimit(unit);
  if (c > limit) {
    throw new AppError(`La cantidad de «${description}» no puede pasar de ${number(limit)} ${unitPlural(limit, unit)}.`, 400);
  }
  return c;
}

/**
 * Frases de `faltantes` que pedían la cantidad de un concepto. Las escribe lib/pricing.ts
 * siempre con el nombre del concepto entre comillas, así se emparejan sin adivinar.
 */
const ASKS_QUANTITY = [
  "Falta la cantidad de ",
  "Revisar ",
  "Cantidad fuera de lo normal en ",
  "Confirmar en la visita: ",
];
const NO_CONCEPTS = "No encontré conceptos de tu catálogo para este trabajo";

/**
 * Quita los faltantes resueltos: los que pedían la cantidad de un concepto que el dueño
 * acaba de poner (agregado o con cantidad cambiada) y el aviso de "sin conceptos" si ya hay
 * partidas. Los demás se quedan: sin un emparejamiento seguro no se borra nada.
 */
export function removeResolvedMissing(
  missing: readonly string[] | undefined,
  resolvedOnes: readonly string[],
  hasLineItems: boolean
): string[] {
  return (missing ?? []).filter((f) => {
    if (hasLineItems && f.startsWith(NO_CONCEPTS)) return false;
    return !resolvedOnes.some((d) => ASKS_QUANTITY.some((p) => f.startsWith(p)) && f.includes(`"${d}"`));
  });
}

/** Cantidad que Coti puede preguntar: un faltante "Falta la cantidad de" con su concepto de Mis precios. */
export type QuantityQuestion = {
  /** La frase de `faltantes` que esta pregunta resuelve. */
  missingItem: string;
  conceptId: string;
  concept: string;
  unit: string;
  /** Tope de la unidad (ver limiteCantidad); null si no tiene. */
  limit: number | null;
};

const MISSING_QUANTITY = /^Falta la cantidad de "(.+)" \((.+)\): medir en la visita\.$/;

/**
 * Faltantes de cantidad que se pueden preguntar: los que nombran un concepto que sigue en
 * Mis precios y que todavía no es partida. Los demás se quedan en la lista de la visita.
 */
export function quantityQuestions(
  missing: readonly string[] | undefined,
  catalog: readonly Pick<PriceEntry, "id" | "concept" | "unit">[],
  items: readonly Pick<LineItem, "description">[]
): QuantityQuestion[] {
  const inQuote = new Set(items.map((it) => norm(it.description)));
  const seenItems = new Set<string>();
  const out: QuantityQuestion[] = [];
  for (const f of missing ?? []) {
    const m = MISSING_QUANTITY.exec(f);
    if (!m) continue;
    const entry = catalog.find((e) => e.concept === m[1] && e.unit === m[2]);
    if (!entry || seenItems.has(entry.id) || inQuote.has(norm(entry.concept))) continue;
    seenItems.add(entry.id);
    const limit = quantityLimit(entry.unit);
    out.push({
      missingItem: f,
      conceptId: entry.id,
      concept: entry.concept,
      unit: entry.unit,
      limit: Number.isFinite(limit) ? limit : null,
    });
  }
  return out;
}

export type EditedLineItems = Pick<Quote, "items" | "subtotal" | "iva" | "total" | "deposit" | "missing">;

/**
 * Aplica la edición a una cotización y devuelve lo que cambia. Lanza AppError 400 si una
 * partida o un concepto no existe, si se repite o si una cantidad rebasa el tope de su unidad.
 * No revisa el estado: eso lo hace quien guarda (ver editarCotizacion en lib/quote-store.ts).
 */
export function applyLineItems(
  quote: Pick<Quote, "items" | "missing" | "depositRule">,
  lineItems: readonly EditedLineItem[],
  catalog: readonly PriceEntry[]
): EditedLineItems {
  const items: LineItem[] = [];
  const resolvedOnes: string[] = [];
  const usedOnes = new Set<number>();
  const added = new Set<string>();

  for (const p of lineItems) {
    if (p.lineItem !== undefined) {
      const prev = quote.items[p.lineItem];
      if (!prev) throw new AppError("Esa partida ya no está en la cotización. Recarga la página.", 400);
      if (usedOnes.has(p.lineItem)) throw new AppError(`«${prev.description}» viene dos veces.`, 400);
      usedOnes.add(p.lineItem);
      const quantity = reviewQuantity(p.quantity, prev.description, prev.unit);
      if (quantity === prev.quantity) {
        items.push(prev);
        continue;
      }
      // La cantidad la puso el dueño: el cálculo, la fuente y la conversión de Coti ya no aplican.
      const newQuote: LineItem = { ...prev, quantity, total: lineTotal(quantity, prev.unitPrice) };
      delete newQuote.calculation;
      delete newQuote.source;
      delete newQuote.conversion;
      items.push(newQuote);
      resolvedOnes.push(prev.description);
      continue;
    }

    const entry = catalog.find((e) => e.id === p.conceptId);
    if (!entry) throw new AppError("Ese concepto ya no está en Mis precios. Recarga la página.", 400);
    if (added.has(entry.id)) throw new AppError(`«${entry.concept}» viene dos veces.`, 400);
    added.add(entry.id);
    const quantity = reviewQuantity(p.quantity, entry.concept, entry.unit);
    items.push({
      description: entry.concept,
      quantity,
      unit: entry.unit,
      unitPrice: entry.price,
      total: lineTotal(quantity, entry.price),
      // Copia del costo, igual que al cotizar: la ganancia de esta cotización no se mueve después.
      ...(typeof entry.cost === "number" && Number.isFinite(entry.cost) ? { unitCost: entry.cost } : {}),
    });
    resolvedOnes.push(entry.concept);
  }

  // Un concepto agregado que ya era partida se duplicaría: se corrige la cantidad de la que ya está.
  const seenItems = new Set<string>();
  for (const it of items) {
    const k = norm(it.description);
    if (seenItems.has(k)) throw new AppError(`«${it.description}» ya está en la cotización: cambia su cantidad.`, 400);
    seenItems.add(k);
  }

  const missing = removeResolvedMissing(quote.missing, resolvedOnes, items.length > 0);
  return { items, ...calculateTotals(items, quote.depositRule), missing };
}
