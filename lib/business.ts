import type { Terms, Quote } from "./types";

/** Perfil del negocio que emite las cotizaciones. Se guarda en Postgres (lib/business-store.ts). */
export type BusinessProfile = {
  name: string;
  contactName: string;
  phone: string;
  city: string;
  /** Giro o descripción corta ("Climas y refrigeración"). Opcional. */
  industry: string;
  /** Opcional: si viene vacío no se imprime. */
  rfc: string;
  /** Opcional: si viene vacío no se imprime. */
  email: string;
  /** Días naturales que vale la cotización desde su fecha de emisión. */
  validityDays: number;
  /** Porcentaje del total que se pide de anticipo en las cotizaciones nuevas. */
  depositPct: number;
  paymentTerms: string;
  warranty: string;
  /** Cuenta para el anticipo. Sin CLABE, la página del cliente no muestra datos de transferencia. */
  bank: string;
  clabe: string;
  accountHolder: string;
};

/** Con lo que arranca un negocio nuevo. El dueño lo revisa en /bienvenida antes de cotizar. */
export const INITIAL_TERMS = {
  validityDays: 15,
  depositPct: 50,
  paymentTerms:
    "Con el anticipo se programa y arranca la obra; el resto se liquida al terminar el trabajo.",
  warranty:
    "12 meses en mano de obra. Los materiales conservan la garantía de su fabricante. La garantía no cubre daños por golpes, perforaciones o modificaciones posteriores a la obra.",
} as const;

/** Las condiciones que valen para una cotización: las que se guardaron al mandarla o, en borrador, las del negocio. */
export function termsOf(quote: Pick<Quote, "terms">, business: Terms): Terms {
  const { validityDays, paymentTerms, warranty } = quote.terms ?? business;
  return { validityDays, paymentTerms, warranty };
}

/** URL pública de la app, sin barra final. Vacía si no se conoce. */
export function publicUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = env.COTI_URL_PUBLICA?.trim() || "";
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}
