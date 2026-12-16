import type { Condiciones, Quote } from "./types";

/** Perfil del negocio que emite las cotizaciones. Se guarda en Postgres (lib/business-store.ts). */
export type BusinessProfile = {
  nombre: string;
  responsable: string;
  telefono: string;
  ciudad: string;
  /** Giro o descripción corta ("Climas y refrigeración"). Opcional. */
  giro: string;
  /** Opcional: si viene vacío no se imprime. */
  rfc: string;
  /** Opcional: si viene vacío no se imprime. */
  correo: string;
  /** Días naturales que vale la cotización desde su fecha de emisión. */
  vigenciaDias: number;
  /** Porcentaje del total que se pide de anticipo en las cotizaciones nuevas. */
  anticipoPct: number;
  condicionesPago: string;
  garantia: string;
  /** Cuenta para el anticipo. Sin CLABE, la página del cliente no muestra datos de transferencia. */
  banco: string;
  clabe: string;
  titular: string;
};

/** Con lo que arranca un negocio nuevo. El dueño lo revisa en /bienvenida antes de cotizar. */
export const CONDICIONES_INICIALES = {
  vigenciaDias: 15,
  anticipoPct: 50,
  condicionesPago:
    "Con el anticipo se programa y arranca la obra; el resto se liquida al terminar el trabajo.",
  garantia:
    "12 meses en mano de obra. Los materiales conservan la garantía de su fabricante. La garantía no cubre daños por golpes, perforaciones o modificaciones posteriores a la obra.",
} as const;

/** Las condiciones que valen para una cotización: las que se guardaron al mandarla o, en borrador, las del negocio. */
export function condicionesDe(quote: Pick<Quote, "condiciones">, negocio: Condiciones): Condiciones {
  const { vigenciaDias, condicionesPago, garantia } = quote.condiciones ?? negocio;
  return { vigenciaDias, condicionesPago, garantia };
}

/** URL pública de la app, sin barra final. Vacía si no se conoce. */
export function urlPublica(env: Record<string, string | undefined> = process.env): string {
  const raw = env.COTI_URL_PUBLICA?.trim() || env.RAILWAY_PUBLIC_DOMAIN?.trim() || "";
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}
