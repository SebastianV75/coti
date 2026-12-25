import { AppError } from "./errors";
import { money2, round2 } from "./format";
import type { DiscountRule, Quote } from "./types";

/**
 * The discount the owner agrees with the client. The figures people say out loud ("déjalo en $15,000", "quítale $500")
 * are what the client pays, so they include IVA; the document takes the discount off the subtotal, before IVA.
 */

export const IVA = 0.16;

export const DISCOUNT_PCT_MAX = 99;

/** The base and the IVA of a figure that already includes it. They add up to it: the IVA takes the odd cent. */
export function splitIva(total: number): { base: number; iva: number } {
  const base = round2(total / (1 + IVA));
  return { base, iva: round2(total - base) };
}

/** What the line items cost with IVA and without a discount. */
export function fullTotal(subtotal: number): number {
  return round2(subtotal + round2(subtotal * IVA));
}

/**
 * Discount, IVA and total. They always add up to the cent: subtotal - discount + iva = total. With an agreed figure the
 * total is that figure: not every amount can be split into a base and its exact 16 % ($15,000.00 cannot), and there
 * the IVA takes the cent that is left over.
 */
export function discounted(subtotal: number, rule?: DiscountRule): { discount: number; iva: number; total: number } {
  const full = fullTotal(subtotal);
  if (rule?.type === "percent") {
    const discount = round2((subtotal * rule.value) / 100);
    const base = round2(subtotal - discount);
    const iva = round2(base * IVA);
    return { discount, iva, total: round2(base + iva) };
  }
  const target = !rule ? full : rule.type === "total" ? rule.value : round2(full - rule.value);
  if (target >= full || target <= 0) return { discount: 0, iva: round2(subtotal * IVA), total: full };
  const base = Math.min(splitIva(target).base, subtotal);
  return { discount: round2(subtotal - base), iva: round2(target - base), total: target };
}

/** Why a discount cannot apply to these line items; null if it can. The screen and the server say the same. */
export function discountProblem(subtotal: number, rule: DiscountRule): string | null {
  const full = fullTotal(subtotal);
  // A cent off a small total can disappear in the rounding: a discount of $0.00 would not be seen in the quote.
  const tooSmall = () => (discounted(subtotal, rule).discount > 0 ? null : "Ese descuento es muy chico para este total.");
  if (rule.type === "percent") {
    return discounted(subtotal, rule).total > 0 ? tooSmall() : "Con ese descuento el total queda en $0.00.";
  }
  if (rule.type === "amount") {
    return rule.value < full ? tooSmall() : `El descuento tiene que ser menor que el total (${money2(full)}).`;
  }
  if (rule.value < full) return tooSmall();
  return rule.value === full
    ? `Ese ya es el total sin descuento (${money2(full)}).`
    : `Sin descuento el total es ${money2(full)}. Para cobrar más, sube el precio de una partida.`;
}

/** Throws AppError 400 if the discount does not apply to these line items. */
export function checkDiscount(subtotal: number, rule: DiscountRule): void {
  const problem = discountProblem(subtotal, rule);
  if (problem) throw new AppError(problem, 400);
}

/** What the client stops paying, with IVA. It is the figure that is told to people; `discount` is the one in the sums. */
export function savings(q: Pick<Quote, "subtotal" | "total">): number {
  return round2(fullTotal(q.subtotal) - q.total);
}

/** Round figures just below a total, from the closest one: what is usually agreed on site. */
export function roundTotals(full: number): number[] {
  const step = 10 ** Math.max(1, Math.floor(Math.log10(Math.max(full, 1))) - 1);
  const below = (n: number) => (Math.ceil(full / n) - 1) * n;
  return [...new Set([below(Math.max(step / 10, 10)), below(step), below(step * 5)])].filter((n) => n >= full * 0.7 && n > 0);
}
