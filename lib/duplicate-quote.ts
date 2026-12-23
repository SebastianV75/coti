import { lineItemFrom } from "./edit-line-items";
import { savings } from "./discount";
import { money2 } from "./format";
import { FOLLOW_UP_DAYS, addDays } from "./follow-up";
import { calculateTotals, isAboutConcept, norm, standardMessage } from "./pricing";
import type { LineItem, NewQuoteInput, PriceEntry, Quote } from "./types";

/**
 * Repeats a quote for another similar job: same line items, quantities and job, with today's
 * "Mis precios". What was negotiated stays behind: a price changed by hand goes back to today's and the discount is not
 * copied; a free-form concept has no other price, so it keeps its own. It starts without a client: the copy is usually for someone else, and a WhatsApp
 * button that opens the previous client's chat would send it to the wrong person.
 */

/** Marks the copy in `steps`, which only the owner's side reads. */
const STEP_ID = "duplicate";

export const isCopy = (q: Pick<Quote, "steps">) => q.steps.some((s) => s.id === STEP_ID);

/** What the copy left out, for the owner; empty if it is the same work at the same terms. */
export const leftOutOfCopy = (q: Pick<Quote, "steps">) => q.steps.find((s) => s.id === STEP_ID)?.detail ?? "";

/**
 * A line item stores its concept's name and unit, not its id: that is what it is found by. There may be
 * several, because "Mis precios" allows the same name in two categories.
 */
function entriesOf(item: LineItem, catalog: readonly PriceEntry[]): PriceEntry[] {
  const same = catalog.filter((e) => e.unit === item.unit && norm(e.concept) === norm(item.description));
  const exact = same.filter((e) => e.concept === item.description);
  return exact.length ? exact : same;
}

/** The concept with today's price; undefined if there is none or it is not clear which one it was. */
function entryOf(item: LineItem, catalog: readonly PriceEntry[]): PriceEntry | undefined {
  const [first, ...others] = entriesOf(item, catalog);
  return others.every((e) => e.price === first.price && e.cost === first.cost) ? first : undefined;
}

/**
 * Line items that do not have the price of "Mis precios": it changed, the concept is no longer there, or
 * several have its name and none has that price.
 */
export function withoutCurrentPrice(items: readonly LineItem[], catalog: readonly PriceEntry[]): string[] {
  return items.filter((it) => !entriesOf(it, catalog).some((e) => e.price === it.unitPrice)).map((it) => it.description);
}

export function duplicateQuote(
  original: Quote,
  { id, catalog, now = new Date() }: { id: string; catalog: readonly PriceEntry[]; now?: Date }
): NewQuoteInput {
  const items = original.items.map((it): LineItem => {
    const entry = entryOf(it, catalog);
    if (entry) return lineItemFrom(entry, it.quantity);
    // It keeps the price it had, and the page tells the owner. How the quantity was obtained belonged to the other job.
    const { description, quantity, unit, unitPrice, total, unitCost } = it;
    return { description, quantity, unit, unitPrice, total, ...(unitCost !== undefined ? { unitCost } : {}) };
  });
  // The client reads these in their link: what the AI wrote freely may name the other client or what they asked for.
  const missing = (original.missing ?? []).filter(isAboutConcept);

  // Without the discount, which was agreed with the other client.
  const { subtotal, iva, total, deposit } = calculateTotals(items, original.depositRule);
  const totals = { subtotal, iva, total, deposit };

  return {
    id,
    createdAt: now.toISOString(),
    status: "draft",
    client: { name: "", phone: "", address: "" },
    // When it starts was agreed with the other client.
    job: { ...original.job, timing: "" },
    items,
    ...totals,
    depositRule: original.depositRule,
    transcript: "",
    message: standardMessage("", original.job.description),
    steps: [{ id: STEP_ID, tool: "cotizacion.duplicar", label: `Copié la ${original.folio}`, detail: original.discount ? `Sin el descuento de ${money2(savings(original))}` : "", ms: 0, status: "ok" }],
    ...(missing.length ? { missing } : {}),
    followUpAt: addDays(now, FOLLOW_UP_DAYS).toISOString(),
    photos: 0,
    origin: "manual",
  };
}
