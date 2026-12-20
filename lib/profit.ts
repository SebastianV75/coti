import { money2, round2 } from "./format";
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

/** Estimated profit of a quote with the cost copied into each line item. Owner only. */
export function estimatedProfit(items: readonly LineItem[]): Profit {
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
  sale = round2(sale);
  return {
    profit: round2(sale - cost),
    cost,
    sale,
    profitPct: pctOfPrice(sale, cost),
    withCost,
    noCost: items.length - withCost,
  };
}

/** The only thing the client sees in their link: the whole page is serialized to their browser. */
export type QuoteClient = Pick<Quote, "id" | "folio" | "status" | "subtotal" | "iva" | "total" | "deposit" | "depositRule"> & {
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
    iva: q.iva,
    total: q.total,
    deposit: q.deposit,
    depositRule: q.depositRule,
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
