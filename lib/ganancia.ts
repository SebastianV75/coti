import type { LineItem, Quote } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

export type Ganancia = {
  /** Venta menos costo de las partidas que tienen costo, sin IVA. */
  ganancia: number;
  costo: number;
  /** Venta (sin IVA) de las partidas con costo. */
  venta: number;
  /** Ganancia sobre la venta de esas partidas, en %. null si no hay venta con costo. */
  margenPct: number | null;
  conCosto: number;
  sinCosto: number;
};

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
    margenPct: venta > 0 ? Math.round(((venta - costo) / venta) * 1000) / 10 : null,
    conCosto,
    sinCosto: items.length - conCosto,
  };
}

/**
 * Copia de la cotización para lo que ve el cliente (página de pago, imágenes para compartir):
 * sin costos. La ganancia se calcula con ellos, así que sin costos tampoco hay ganancia.
 */
export function paraCliente(quote: Quote): Quote {
  return {
    ...quote,
    items: quote.items.map((it) => {
      const copia = { ...it };
      delete copia.costoUnitario;
      return copia;
    }),
  };
}
