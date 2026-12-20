import { round2 } from "./format";
import type { DepositRule, Quote } from "./types";

/**
 * Cuánto se pide de anticipo. Cada cotización guarda su regla: al corregir las partidas, un
 * porcentaje se vuelve a calcular y un monto fijo se queda igual.
 */

export const DEPOSIT_PCT_MIN = 1;
export const DEPOSIT_PCT_MAX = 100;

/** Importe del anticipo. Un monto fijo nunca pasa del total. */
export function calculateDeposit(total: number, rule: DepositRule): number {
  return rule.type === "amount" ? Math.min(round2(rule.value), total) : round2((total * rule.value) / 100);
}

/** "Anticipo del 30%" o, si es un monto fijo, "Anticipo". El importe siempre va al lado. */
export function depositLabel(q: Pick<Quote, "depositRule">): string {
  return q.depositRule.type === "percent" ? `Anticipo del ${q.depositRule.value}%` : "Anticipo";
}

/**
 * El texto de condiciones de pago habla de porcentajes y ninguno es el del anticipo: el cliente
 * leería dos cosas distintas. `pct` es null cuando el anticipo es un monto fijo.
 */
export function contradictsDeposit(paymentTerms: string, pct: number | null): boolean {
  const stated = [...paymentTerms.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => Number(m[1].replace(",", ".")));
  return stated.length > 0 && (pct === null || !stated.includes(pct));
}

/** Redondea hacia arriba a cientos, para pedir un importe cerrado que no enseñe el costo exacto. */
export function depositFromCost(cost: number, total: number): number {
  return Math.min(Math.ceil(cost / 100) * 100, total);
}
