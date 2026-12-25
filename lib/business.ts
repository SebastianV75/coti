import { DEFAULT_VALIDITY_DAYS } from "../human/numeros";
import type { Terms, Quote } from "./types";

/** Profile of the business that issues the quotes. Saved in Postgres (lib/business-store.ts). */
export type BusinessProfile = {
  name: string;
  contactName: string;
  phone: string;
  city: string;
  /** Trade or short description ("Climas y refrigeración"). Optional. */
  industry: string;
  /** Optional: if empty it is not printed. */
  rfc: string;
  /** Optional: if empty it is not printed. */
  email: string;
  /** Calendar days the quote is valid from its issue date. */
  validityDays: number;
  /** Percentage of the total requested as deposit on new quotes. */
  depositPct: number;
  paymentTerms: string;
  warranty: string;
  /** Account for the deposit. Without a CLABE, the client page does not show transfer details. */
  bank: string;
  clabe: string;
  accountHolder: string;
};

/** What a new business starts with. The owner reviews it in /bienvenida before quoting. */
export const INITIAL_TERMS = {
  validityDays: DEFAULT_VALIDITY_DAYS,
  depositPct: 50,
  paymentTerms:
    "Con el anticipo se programa y arranca la obra; el resto se liquida al terminar el trabajo.",
  warranty:
    "12 meses en mano de obra. Los materiales conservan la garantía de su fabricante. La garantía no cubre daños por golpes, perforaciones o modificaciones posteriores a la obra.",
} as const;

/** The terms that apply to a quote: the ones saved when it was sent or, for a draft, the business's. */
export function termsOf(quote: Pick<Quote, "terms">, business: Terms): Terms {
  const { validityDays, paymentTerms, warranty } = quote.terms ?? business;
  return { validityDays, paymentTerms, warranty };
}

/** Public URL of the app, without a trailing slash. Empty if unknown. */
export function publicUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = env.COTI_URL_PUBLICA?.trim() || "";
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

/** Field limits for the business form and API (no zod, safe for initial client bundles). */
export const BUSINESS_LIMITS = {
  name: 80,
  contactName: 80,
  phone: 20,
  city: 80,
  industry: 120,
  paymentTerms: 600,
  warranty: 600,
  rfc: 13,
  email: 120,
  bank: 40,
  accountHolder: 80,
  validityMin: 1,
  validityMax: 365,
} as const;

/**
 * Checks an 18-digit CLABE with its check digit: the weights 3, 7, 1 repeat and
 * the last digit of each product is summed. It catches the typing mistake before the
 * client tries to deposit into an account that does not exist.
 */
export function validClabe(clabe: string): boolean {
  if (!/^\d{18}$/.test(clabe)) return false;
  const sum = [...clabe.slice(0, 17)].reduce((s, d, i) => s + ((Number(d) * [3, 7, 1][i % 3]) % 10), 0);
  return (10 - (sum % 10)) % 10 === Number(clabe[17]);
}

/**
 * Does it look like an RFC? 3 letters (company) or 4 (person), the date as yymmdd and 3 characters more. The check
 * digit is not verified: the SAT has issued some that do not follow the rule.
 */
export function validRfc(rfc: string): boolean {
  const date = /^[A-ZÑ&]{3,4}\d{2}(\d{2})(\d{2})[A-Z0-9]{3}$/.exec(rfc);
  if (!date) return false;
  const [month, day] = [Number(date[1]), Number(date[2])];
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}
