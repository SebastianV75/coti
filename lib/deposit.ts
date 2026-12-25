import { DEPOSIT_PCT_MAX, DEPOSIT_PCT_MIN } from "../human/numeros";
import { round2 } from "./format";
import type { DepositRule, Quote } from "./types";

/**
 * How much deposit is requested. Each quote stores its own rule: when the line items are
 * corrected, a percentage is recalculated and a fixed amount stays the same.
 */

export { DEPOSIT_PCT_MAX, DEPOSIT_PCT_MIN };

/** Deposit amount. A fixed amount never exceeds the total. */
export function calculateDeposit(total: number, rule: DepositRule): number {
  return rule.type === "amount" ? Math.min(round2(rule.value), total) : round2((total * rule.value) / 100);
}

/** "Anticipo del 30%" or, for a fixed amount, "Anticipo". The amount always goes next to it. */
export function depositLabel(q: Pick<Quote, "depositRule">): string {
  return q.depositRule.type === "percent" ? `Anticipo del ${q.depositRule.value}%` : "Anticipo";
}

/**
 * The payment terms text talks about percentages and none of them is the deposit's: the client
 * would read two different things. `pct` is null when the deposit is a fixed amount.
 */
export function contradictsDeposit(paymentTerms: string, pct: number | null): boolean {
  const stated = (paymentTerms.match(/\d+(?:[.,]\d+)?\s*%/g) ?? []).map((m) => parseFloat(m.replace(",", ".")));
  return stated.length > 0 && (pct === null || !stated.includes(pct));
}

/** Rounds up to hundreds, to ask for a round amount that does not reveal the exact cost. */
export function depositFromCost(cost: number, total: number): number {
  return Math.min(Math.ceil(cost / 100) * 100, total);
}
