import { removeMissing } from "./client-details";
import { lineItemFrom } from "./edit-line-items";
import { FOLLOW_UP_DAYS, addDays } from "./follow-up";
import { calculateTotals, norm, PRICES_IN_NOTE, standardMessage } from "./pricing";
import type { LineItem, NewQuoteInput, PriceEntry, Quote } from "./types";

/**
 * Repeats a quote for another similar job: same line items, quantities and job, with today's
 * "Mis precios". It starts without a client: the copy is usually for someone else, and a WhatsApp
 * button that opens the previous client's chat would send it to the wrong person.
 */

/** Marks the copy in `steps`, which only the owner's side reads. */
const STEP_ID = "duplicate";

export const isCopy = (q: Pick<Quote, "steps">) => q.steps.some((s) => s.id === STEP_ID);

/** A line item stores its concept's name and unit, not its id: that is what it is found by. */
function entryOf(item: LineItem, catalog: readonly PriceEntry[]): PriceEntry | undefined {
  const same = catalog.filter((e) => e.unit === item.unit && norm(e.concept) === norm(item.description));
  return same.find((e) => e.concept === item.description) ?? same[0];
}

/** Line items whose concept is no longer in "Mis precios": there is no current price for them. */
export function withoutCurrentPrice(items: readonly LineItem[], catalog: readonly PriceEntry[]): string[] {
  return items.filter((it) => !entryOf(it, catalog)).map((it) => it.description);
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
  const missing = removeMissing(original.missing, { name: true, phone: true }).filter((f) => !f.startsWith(PRICES_IN_NOTE));

  return {
    id,
    createdAt: now.toISOString(),
    status: "draft",
    client: { name: "", phone: "", address: "" },
    // When it starts was agreed with the other client.
    job: { ...original.job, timing: "" },
    items,
    ...calculateTotals(items, original.depositRule),
    depositRule: original.depositRule,
    transcript: "",
    message: standardMessage("", original.job.description),
    steps: [{ id: STEP_ID, tool: "cotizacion.duplicar", label: `Copié la ${original.folio}`, detail: "", ms: 0, status: "ok" }],
    ...(missing.length ? { missing } : {}),
    followUpAt: addDays(now, FOLLOW_UP_DAYS).toISOString(),
    photos: 0,
    origin: "manual",
  };
}
