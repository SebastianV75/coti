import { AppError } from "./errors";
import { calculateTotals, quantityLimit, norm, lineTotal } from "./pricing";
import { number, round2, unitPlural } from "./format";
import type { EditedLineItem } from "./schemas";
import type { LineItem, PriceEntry, Quote } from "./types";

/**
 * The owner corrects the line items Coti built: changes quantities, removes line items or adds
 * concepts from "Mis precios". Prices never come from the browser: what was already there keeps
 * its stored price and cost; what is added takes those of the current catalog. The totals
 * come from `calculateTotals`, the same calculation the agent uses.
 */

/** States in which the line items can still be corrected. */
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
 * `missing` phrases that asked for the quantity of a concept. lib/pricing.ts always writes them
 * with the concept name in quotes, so they are matched without guessing.
 */
const ASKS_QUANTITY = [
  "Falta la cantidad de ",
  "Revisar ",
  "Cantidad fuera de lo normal en ",
  "Confirmar en la visita: ",
];
const NO_CONCEPTS = "No encontré conceptos de tu catálogo para este trabajo";

/**
 * Removes the resolved missing items: those that asked for the quantity of a concept the owner
 * has just set (added or with a changed quantity) and the "no concepts" notice if there are
 * line items now. The rest stay: without a safe match nothing is deleted.
 */
export function removeResolvedMissing(
  missing: readonly string[] | undefined,
  resolvedConcepts: readonly string[],
  hasLineItems: boolean
): string[] {
  return (missing ?? []).filter((f) => {
    if (hasLineItems && f.startsWith(NO_CONCEPTS)) return false;
    return !resolvedConcepts.some((d) => ASKS_QUANTITY.some((p) => f.startsWith(p)) && f.includes(`"${d}"`));
  });
}

/** Quantity Coti can ask about: a "Falta la cantidad de" missing item with its concept from "Mis precios". */
export type QuantityQuestion = {
  /** The `missing` phrase that this question resolves. */
  missingItem: string;
  conceptId: string;
  concept: string;
  unit: string;
  /** Cap for the unit (see quantityLimit); null if it has none. */
  limit: number | null;
};

const MISSING_QUANTITY = /^Falta la cantidad de "(.+)" \((.+)\): medir en la visita\.$/;

/**
 * Quantity missing items that can be asked about: those that name a concept that is still in
 * "Mis precios" and is not a line item yet. The rest stay in the visit list.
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

/** A concept from "Mis precios" as a line item, with its current price and cost. */
export function lineItemFrom(entry: PriceEntry, quantity: number): LineItem {
  return {
    description: entry.concept,
    quantity,
    unit: entry.unit,
    unitPrice: entry.price,
    total: lineTotal(quantity, entry.price),
    // Copy of the cost, as when quoting: the profit of this quote does not change afterwards.
    ...(typeof entry.cost === "number" && Number.isFinite(entry.cost) ? { unitCost: entry.cost } : {}),
  };
}

export type EditedLineItems = Pick<Quote, "items" | "subtotal" | "iva" | "total" | "deposit" | "missing">;

/**
 * Applies the edit to a quote and returns what changes. Throws AppError 400 if a line item
 * or a concept does not exist, if it is repeated or if a quantity exceeds the cap of its unit.
 * It does not check the status: that is up to whoever saves (see editQuote in lib/quote-store.ts).
 */
export function applyLineItems(
  quote: Pick<Quote, "items" | "missing" | "depositRule">,
  lineItems: readonly EditedLineItem[],
  catalog: readonly PriceEntry[]
): EditedLineItems {
  const items: LineItem[] = [];
  const resolvedConcepts: string[] = [];
  const usedItems = new Set<number>();
  const added = new Set<string>();

  for (const p of lineItems) {
    if (p.lineItem !== undefined) {
      const prev = quote.items[p.lineItem];
      if (!prev) throw new AppError("Esa partida ya no está en la cotización. Recarga la página.", 400);
      if (p.description !== undefined && p.description !== prev.description) {
        throw new AppError("Esta cotización cambió en otra pantalla. Recarga la página y vuelve a corregirla.", 409);
      }
      if (usedItems.has(p.lineItem)) throw new AppError(`«${prev.description}» viene dos veces.`, 400);
      usedItems.add(p.lineItem);
      const quantity = reviewQuantity(p.quantity, prev.description, prev.unit);
      if (quantity === prev.quantity) {
        items.push(prev);
        continue;
      }
      // The owner set the quantity: Coti's calculation, source and conversion no longer apply.
      const newQuote: LineItem = { ...prev, quantity, total: lineTotal(quantity, prev.unitPrice) };
      delete newQuote.calculation;
      delete newQuote.source;
      delete newQuote.conversion;
      items.push(newQuote);
      resolvedConcepts.push(prev.description);
      continue;
    }

    const entry = catalog.find((e) => e.id === p.conceptId);
    if (!entry) throw new AppError("Ese concepto ya no está en Mis precios. Recarga la página.", 400);
    if (added.has(entry.id)) throw new AppError(`«${entry.concept}» viene dos veces.`, 400);
    added.add(entry.id);
    const quantity = reviewQuantity(p.quantity, entry.concept, entry.unit);
    items.push(lineItemFrom(entry, quantity));
    resolvedConcepts.push(entry.concept);
  }

  // An added concept that was already a line item would be duplicated: the quantity of the existing one is corrected.
  const seenItems = new Set<string>();
  for (const it of items) {
    const k = norm(it.description);
    if (seenItems.has(k)) throw new AppError(`«${it.description}» ya está en la cotización: cambia su cantidad.`, 400);
    seenItems.add(k);
  }

  const missing = removeResolvedMissing(quote.missing, resolvedConcepts, items.length > 0);
  return { items, ...calculateTotals(items, quote.depositRule), missing };
}
