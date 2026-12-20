import { money2, round2 } from "./format";
import type { LineItem, Quote } from "./types";

export type Profit = {
  /** Venta menos costo de las partidas que tienen costo, sin IVA. */
  profit: number;
  cost: number;
  /** Venta (sin IVA) de las partidas con costo. */
  sale: number;
  /** `pctDelPrecio` de esas partidas. null si no hay venta con costo. */
  profitPct: number | null;
  withCost: number;
  noCost: number;
};

/** El único porcentaje de ganancia que se muestra: sobre el precio de venta, sin decimales. */
export function pctOfPrice(price: number, cost: number): number | null {
  return price > 0 ? Math.round(((price - cost) / price) * 100) : null;
}

/** "Ganancia $15.00 (43% del precio)": lo que se gana con un precio y un costo. */
export function profitText(price: number, cost: number): string {
  const pct = pctOfPrice(price, cost);
  return `Ganancia ${money2(round2(price - cost))}${pct === null ? "" : ` (${pct}% del precio)`}`;
}

/** Ganancia estimada de una cotización con el costo copiado en cada partida. Solo para el dueño. */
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

/** Lo único que ve el cliente en su link: la página se serializa entera a su navegador. */
export type QuoteClient = Pick<Quote, "id" | "folio" | "status" | "subtotal" | "iva" | "total" | "deposit" | "depositRule"> & {
  job: Pick<Quote["job"], "description">;
  items: Pick<LineItem, "description" | "quantity" | "unit" | "total">[];
};

/**
 * Copia para la página del cliente con solo los campos que muestra (lista explícita): sin costos,
 * transcripción, pasos del agente ni datos de contacto. Un campo nuevo de Quote no se cuela.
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

/** Copia para las pantallas del dueño: todo menos los costos (no salen del servidor). */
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
