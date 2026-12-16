import { round2 } from "./format";
import type { AnticipoRegla, Quote } from "./types";

/**
 * Cuánto se pide de anticipo. Cada cotización guarda su regla: al corregir las partidas, un
 * porcentaje se vuelve a calcular y un monto fijo se queda igual.
 */

export const ANTICIPO_PCT_MIN = 1;
export const ANTICIPO_PCT_MAX = 100;

/** Importe del anticipo. Un monto fijo nunca pasa del total. */
export function calcularAnticipo(total: number, regla: AnticipoRegla): number {
  return regla.tipo === "monto" ? Math.min(round2(regla.valor), total) : round2((total * regla.valor) / 100);
}

/** "Anticipo del 30%" o, si es un monto fijo, "Anticipo". El importe siempre va al lado. */
export function etiquetaAnticipo(q: Pick<Quote, "anticipoRegla">): string {
  return q.anticipoRegla.tipo === "porcentaje" ? `Anticipo del ${q.anticipoRegla.valor}%` : "Anticipo";
}

/**
 * El texto de condiciones de pago habla de porcentajes y ninguno es el del anticipo: el cliente
 * leería dos cosas distintas. `pct` es null cuando el anticipo es un monto fijo.
 */
export function contradiceAnticipo(condicionesPago: string, pct: number | null): boolean {
  const dichos = [...condicionesPago.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => Number(m[1].replace(",", ".")));
  return dichos.length > 0 && (pct === null || !dichos.includes(pct));
}

/** Redondea hacia arriba a cientos, para pedir un importe cerrado que no enseñe el costo exacto. */
export function anticipoDeCosto(costo: number, total: number): number {
  return Math.min(Math.ceil(costo / 100) * 100, total);
}
