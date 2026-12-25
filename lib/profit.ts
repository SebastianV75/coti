import { money2, round2 } from "./format";
import { depositIn } from "./job-progress";
import type { LineItem, Quote } from "./types";

export type Profit = {
  /** Sales minus cost of the line items that have a cost, without IVA. */
  profit: number;
  cost: number;
  /** Sales (without IVA) of the line items with a cost. */
  sale: number;
  /** `pctOfPrice` of those line items. null if there is no sale with a cost. */
  profitPct: number | null;
  withCost: number;
  noCost: number;
};

/** The only profit percentage that is shown: on the sale price, without decimals. */
export function pctOfPrice(price: number, cost: number): number | null {
  return price > 0 ? Math.round(((price - cost) / price) * 100) : null;
}

/** "Ganancia $15.00 (43% del precio)": what is earned with a price and a cost. */
export function profitText(price: number, cost: number): string {
  const pct = pctOfPrice(price, cost);
  return `Ganancia ${money2(round2(price - cost))}${pct === null ? "" : ` (${pct}% del precio)`}`;
}

/** "Ganas $15.00 (43%)" or "Pierdes $5.00": the same figures, for a row of the price list. */
export function profitShort(price: number, cost: number): string {
  if (cost > price) return `Pierdes ${money2(round2(cost - price))}`;
  const pct = pctOfPrice(price, cost);
  return `Ganas ${money2(round2(price - cost))}${pct === null ? "" : ` (${pct}%)`}`;
}

/**
 * Estimated profit of a quote with the cost copied into each line item. Owner only. The discount (before IVA) comes out
 * of the sale; line items without a cost carry their share of it.
 */
export function estimatedProfit(items: readonly Pick<LineItem, "quantity" | "total" | "unitCost">[], discount = 0): Profit {
  let cost = 0;
  let sale = 0;
  let withCost = 0;
  for (const it of items) {
    if (typeof it.unitCost !== "number" || !Number.isFinite(it.unitCost)) continue;
    withCost++;
    cost += it.unitCost * it.quantity;
    sale += it.total;
  }
  cost = round2(cost);
  const subtotal = items.reduce((sum, it) => sum + it.total, 0);
  sale = round2(subtotal > 0 ? sale - (discount * sale) / subtotal : sale);
  return {
    profit: round2(sale - cost),
    cost,
    sale,
    profitPct: pctOfPrice(sale, cost),
    withCost,
    noCost: items.length - withCost,
  };
}

/** Costs of the line items that have one and what they sell for before any discount. Owner only. */
export type JobCosts = { cost: number; sale: number; noCost: number };

/** Notice for the owner when a price is below cost; null if it is not, or if no line item has a cost. */
export function lossText({ cost, sale, noCost }: JobCosts, discount: number, subtotal: number): string | null {
  const profit = round2((subtotal > 0 ? sale - (discount * sale) / subtotal : sale) - cost);
  if (profit >= 0) return null;
  const partial = noCost === 0 ? "" : noCost === 1 ? ", sin contar 1 concepto sin costo" : `, sin contar ${noCost} conceptos sin costo`;
  return `Quedas ${money2(-profit)} por debajo de tu costo${partial}.`;
}

/** The only thing the client sees in their link: the whole page is serialized to their browser. */
export type QuoteClient = Pick<Quote, "id" | "folio" | "status" | "subtotal" | "discount" | "iva" | "total" | "extrasTotal" | "deposit" | "depositRule" | "startsOn"> & {
  job: Pick<Quote["job"], "description">;
  items: Pick<LineItem, "description" | "quantity" | "unit" | "total">[];
};

/**
 * Copy for the client page with only the fields it shows (explicit list): no costs,
 * transcript, agent steps or contact details. A new Quote field does not slip in.
 */
export function forClient(q: Quote): QuoteClient {
  return {
    id: q.id,
    folio: q.folio,
    status: q.status,
    job: { description: q.job.description },
    items: q.items.map(({ description, quantity, unit, total }) => ({ description, quantity, unit, total })),
    subtotal: q.subtotal,
    // Only when there is one: a quote without a discount keeps the version its client already has open.
    ...(q.discount ? { discount: q.discount } : {}),
    iva: q.iva,
    total: q.total,
    extrasTotal: q.extrasTotal,
    deposit: q.deposit,
    depositRule: q.depositRule,
    // The day is set apart by the deposit: before it there is nothing to promise.
    ...(q.startsOn && depositIn(q.status) ? { startsOn: q.startsOn } : {}),
  };
}

/** Copy for the owner's screens: everything but the costs (they do not leave the server). */
export function noCosts(quote: Quote): Quote {
  return {
    ...quote,
    items: quote.items.map((it) => {
      const copy = { ...it };
      delete copy.unitCost;
      return copy;
    }),
  };
}
