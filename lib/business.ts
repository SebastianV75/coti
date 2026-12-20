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
  validityDays: 15,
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
