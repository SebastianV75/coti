import { round2 } from "./format";

/**
 * Limits and amount helpers for "Mis precios" (no zod, safe for initial client bundles).
 * Re-exported from `lib/catalog-input.ts`.
 */

export const CATALOG_LIMITS = {
  /** Concepts in total: the id enum goes in the AI schema on each quote. */
  maxConcepts: 300,
  maxImportRows: 200,
  /** Characters of the pasted text (about 200 rows with room to spare). */
  maxImportText: 60_000,
  concept: 120,
  category: 40,
  priceMax: 1_000_000,
  costMax: 1_000_000,
  increaseMax: 1000,
} as const;

export const DEFAULT_CATEGORY = "General";

/**
 * Reads an amount written the Mexican way or as Excel copies it: "$1,450.50", "1450", "1 450",
 * "1450,5" (decimal comma), "MXN 300". Returns null if it is not a number.
 */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  let s = raw.trim().replace(/mxn|m\.n\.|pesos?/gi, "").replace(/[$\s\u00a0]/g, "");
  if (!s) return null;
  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) {
    // The last separator is the decimal one: "1,450.50" or "1.450,50".
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (hasComma) {
    s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Suggested price: the cost plus a percentage of the cost. 100 of cost with 30 % → 130. */
export function priceWithIncrease(cost: number, increasePct: number): number {
  return round2(cost * (1 + increasePct / 100));
}

/** Markup over the cost that leads to a price (it is not the profit: see lib/profit.ts). null without a cost. */
export function increaseOf(cost: number | null | undefined, price: number): number | null {
  if (typeof cost !== "number" || !Number.isFinite(cost) || cost <= 0) return null;
  return Math.round(((price - cost) / cost) * 1000) / 10;
}

/** The amount typed in a field, or null while it is not one. */
export const typedAmount = (s: string) => {
  const n = parseAmount(s);
  return n !== null && n >= 0 ? n : null;
};

/** An amount as it is written in a field. */
export const amountText = (n: number) => String(Math.round(n * 100) / 100);

/** Cost, markup and price of a concept as typed. `byIncrease`: the markup is theirs, so the price follows the cost. */
export type PriceFields = { price: string; cost: string; increase: string; byIncrease: boolean };

/**
 * One key typed in one of the three. A markup saved or typed moves the price; with the price as theirs, the cost
 * only tells the markup: the "1" of "15" is already a cost, and it must not become the price.
 */
export function typePrice<F extends PriceFields>(prev: F, field: "price" | "cost" | "increase", value: string): F {
  const next = { ...prev, [field]: value };
  if (field === "increase") next.byIncrease = value.trim() !== "";
  if (field === "price") next.byIncrease = false;
  const cost = typedAmount(next.cost);
  const price = typedAmount(next.price);
  const increase = parseAmount(next.increase);
  if (cost === null) return next;
  if (field !== "price" && next.byIncrease && increase !== null && increase > -100) {
    next.price = amountText(priceWithIncrease(cost, increase));
  } else if (field !== "increase" && price !== null) {
    next.increase = String(increaseOf(cost, price) ?? "");
  }
  return next;
}
