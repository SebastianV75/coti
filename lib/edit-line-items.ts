import { PRICE_NOTICE } from "./client-details";
import { AppError } from "./errors";
import { checkDiscount } from "./discount";
import { calculateTotals, quantityLimit, norm, lineTotal } from "./pricing";
import { number, round2, unitPlural } from "./format";
import type { EditedLineItem } from "./schemas";
import type { DiscountRule, LineItem, PriceEntry, Quote } from "./types";

/**
 * The owner corrects the line items Coti built: changes quantities and unit prices, removes line items, adds concepts
 * from "Mis precios" or free-form ones, and agrees a discount. Only the owner sets a price by hand; without one, what
 * was already there keeps its stored price and what is added takes the current catalog's. Costs and totals never come
 * from the browser: the totals come from `calculateTotals`, the same calculation the agent uses. None of this changes
 * "Mis precios".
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
const OUTSIDE = "No está en tu catálogo: ";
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
    // "No está en tu catálogo: Barandal (3 ml)": the owner added it as a free-form concept.
    if (f.startsWith(OUTSIDE)) {
      const asked = norm(f.slice(OUTSIDE.length).replace(/ \([^()]*\)$/, ""));
      return !resolvedConcepts.some((d) => norm(d) === asked);
    }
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

type Totals = Pick<Quote, "subtotal" | "discount" | "discountRule" | "iva" | "total" | "deposit">;
export type EditedLineItems = Totals & Pick<Quote, "items" | "missing">;

/**
 * Line items and discount of one save. `discount`: a new one, null to remove it, undefined to leave the one there is.
 * An agreed total only survives a change of line items if the owner sends it again: it was agreed for other work, and
 * keeping it would give away what is added. A discount that no longer fits throws AppError 400.
 */
export function applyPrices(
  quote: Pick<Quote, "items" | "missing" | "depositRule" | "discountRule">,
  { lineItems, discount }: { lineItems?: readonly EditedLineItem[]; discount?: DiscountRule | null },
  catalog: readonly PriceEntry[]
): Totals & Partial<EditedLineItems> {
  const edited = lineItems && applyLineItems(quote, lineItems, catalog);
  const items = edited?.items ?? quote.items;
  // A line item left as it was is the same object (applyLineItems): saving without changes keeps the agreement.
  const changed = items.length !== quote.items.length || items.some((it, i) => it !== quote.items[i]);
  const kept = changed && quote.discountRule?.type === "total" ? undefined : quote.discountRule;
  const rule = discount === undefined ? kept : (discount ?? undefined);
  const totals = calculateTotals(items, quote.depositRule, rule);
  if (rule) checkDiscount(totals.subtotal, rule);
  const missing = rule && discount ? withoutPriceNotice(edited?.missing ?? quote.missing) : edited?.missing;
  return { ...edited, ...totals, discountRule: rule, ...(missing ? { missing } : {}) };
}

/** It no longer holds once the owner sets the prices. */
const withoutPriceNotice = (missing: readonly string[] | undefined) => (missing ?? []).filter((f) => !f.startsWith(PRICE_NOTICE));

/**
 * Applies the edit to a quote and returns what changes. Throws AppError 400 if a line item
 * or a concept does not exist, if it is repeated or if a quantity exceeds the cap of its unit.
 * It does not check the status: that is up to whoever saves (see editQuote in lib/quote-store.ts).
 */
export function applyLineItems(
  quote: Pick<Quote, "items" | "missing">,
  lineItems: readonly EditedLineItem[],
  catalog: readonly PriceEntry[]
): Pick<Quote, "items" | "missing"> {
  const items: LineItem[] = [];
  const resolvedConcepts: string[] = [];
  const usedItems = new Set<number>();
  const added = new Set<string>();
  let pricesSet = false;

  for (const p of lineItems) {
    if (p.lineItem !== undefined) {
      const prev = quote.items[p.lineItem];
      if (!prev) throw new AppError("Esa partida ya no está en la cotización. Recarga la página.", 400);
      if (usedItems.has(p.lineItem)) throw new AppError(`«${prev.description}» viene dos veces.`, 400);
      usedItems.add(p.lineItem);
      const quantity = reviewQuantity(p.quantity, prev.description, prev.unit);
      const unitPrice = p.unitPrice ?? prev.unitPrice;
      if (unitPrice !== prev.unitPrice) pricesSet = true;
      if (quantity === prev.quantity) {
        // Same price too: it stays exactly as it was saved.
        items.push(unitPrice === prev.unitPrice ? prev : { ...prev, unitPrice, total: lineTotal(quantity, unitPrice) });
        continue;
      }
      // The owner set the quantity: Coti's calculation, source and conversion no longer apply.
      const newQuote: LineItem = { ...prev, quantity, unitPrice, total: lineTotal(quantity, unitPrice) };
      delete newQuote.calculation;
      delete newQuote.source;
      delete newQuote.conversion;
      items.push(newQuote);
      resolvedConcepts.push(prev.description);
      continue;
    }

    if (p.custom) {
      const { concept, unit } = p.custom;
      const quantity = reviewQuantity(p.quantity, concept, unit);
      // The schema asks for it; a line item without a price is never saved.
      if (p.unitPrice === undefined) throw new AppError(`Ponle precio a «${concept}».`, 400);
      items.push({ description: concept, quantity, unit, unitPrice: p.unitPrice, total: lineTotal(quantity, p.unitPrice) });
      resolvedConcepts.push(concept);
      pricesSet = true;
      continue;
    }

    const entry = catalog.find((e) => e.id === p.conceptId);
    if (!entry) throw new AppError("Ese concepto ya no está en Mis precios. Recarga la página.", 400);
    if (added.has(entry.id)) throw new AppError(`«${entry.concept}» viene dos veces.`, 400);
    added.add(entry.id);
    const quantity = reviewQuantity(p.quantity, entry.concept, entry.unit);
    if (p.unitPrice !== undefined && p.unitPrice !== entry.price) pricesSet = true;
    items.push(lineItemFrom({ ...entry, price: p.unitPrice ?? entry.price }, quantity));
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
  return { items, missing: pricesSet ? withoutPriceNotice(missing) : missing };
}
