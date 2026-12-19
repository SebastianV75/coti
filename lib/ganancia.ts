import { money2, round2 } from "./format";
import type { LineItem, Quote } from "./types";

export type Ganancia = {
  /** Venta menos costo de las partidas que tienen costo, sin IVA. */
  ganancia: number;
  costo: number;
  /** Venta (sin IVA) de las partidas con costo. */
  venta: number;
  /** `pctDelPrecio` de esas partidas. null si no hay venta con costo. */
  gananciaPct: number | null;
  conCosto: number;
  sinCosto: number;
};

/** El único porcentaje de ganancia que se muestra: sobre el precio de venta, sin decimales. */
export function pctDelPrecio(precio: number, costo: number): number | null {
  return precio > 0 ? Math.round(((precio - costo) / precio) * 100) : null;
}

/** "Ganancia $15.00 (43% del precio)": lo que se gana con un precio y un costo. */
export function textoGanancia(precio: number, costo: number): string {
  const pct = pctDelPrecio(precio, costo);
  return `Ganancia ${money2(round2(precio - costo))}${pct === null ? "" : ` (${pct}% del precio)`}`;
}

/** Ganancia estimada de una cotización con el costo copiado en cada partida. Solo para el dueño. */
export function gananciaEstimada(items: readonly LineItem[]): Ganancia {
  let costo = 0;
  let venta = 0;
  let conCosto = 0;
  for (const it of items) {
    if (typeof it.costoUnitario !== "number" || !Number.isFinite(it.costoUnitario)) continue;
    conCosto++;
    costo += it.costoUnitario * it.cantidad;
    venta += it.total;
  }
  costo = round2(costo);
  venta = round2(venta);
  return {
    ganancia: round2(venta - costo),
    costo,
    venta,
    gananciaPct: pctDelPrecio(venta, costo),
    conCosto,
    sinCosto: items.length - conCosto,
  };
}

/** Lo único que ve el cliente en su link: la página se serializa entera a su navegador. */
export type QuoteCliente = Pick<Quote, "id" | "folio" | "status" | "subtotal" | "iva" | "total" | "anticipo" | "anticipoRegla"> & {
  trabajo: Pick<Quote["trabajo"], "descripcion">;
  items: Pick<LineItem, "descripcion" | "cantidad" | "unidad" | "total">[];
};

/**
 * Copia para la página del cliente con solo los campos que muestra (lista explícita): sin costos,
 * transcripción, pasos del agente ni datos de contacto. Un campo nuevo de Quote no se cuela.
 */
export function paraCliente(q: Quote): QuoteCliente {
  return {
    id: q.id,
    folio: q.folio,
    status: q.status,
    trabajo: { descripcion: q.trabajo.descripcion },
    items: q.items.map(({ descripcion, cantidad, unidad, total }) => ({ descripcion, cantidad, unidad, total })),
    subtotal: q.subtotal,
    iva: q.iva,
    total: q.total,
    anticipo: q.anticipo,
    anticipoRegla: q.anticipoRegla,
  };
}

/** Copia para las pantallas del dueño: todo menos los costos (no salen del servidor). */
export function sinCostos(quote: Quote): Quote {
  return {
    ...quote,
    items: quote.items.map((it) => {
      const copia = { ...it };
      delete copia.costoUnitario;
      return copia;
    }),
  };
}
