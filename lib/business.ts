/**
 * Perfil único del negocio que emite las cotizaciones.
 * Los valores por defecto sirven para la demo; cada uno se puede sobrescribir
 * con una variable de entorno (COTI_NEGOCIO_NOMBRE, COTI_NEGOCIO_TELEFONO, etc.).
 */
export type BusinessProfile = {
  nombre: string;
  responsable: string;
  telefono: string;
  ciudad: string;
  /** Opcional: si viene vacío no se imprime. */
  rfc: string;
  /** Opcional: si viene vacío no se imprime. */
  correo: string;
  /** Días naturales que vale la cotización desde su fecha de emisión. */
  vigenciaDias: number;
  condicionesPago: string;
  garantia: string;
  /** URL pública de la app (sin barra final), para armar el link de pago. Vacío si no se conoce. */
  urlPublica: string;
};

export const DEFAULT_BUSINESS: BusinessProfile = {
  nombre: "Impermeabilizaciones Valenzuela",
  responsable: "Sebastián Valenzuela",
  telefono: "33 3615 2048",
  ciudad: "Guadalajara, Jalisco",
  rfc: "",
  correo: "",
  vigenciaDias: 15,
  condicionesPago:
    "Anticipo del 50% para programar y arrancar la obra; el 50% restante se liquida contra entrega del trabajo terminado.",
  garantia:
    "12 meses en mano de obra. Los materiales conservan la garantía de su fabricante. La garantía no cubre daños por golpes, perforaciones o modificaciones posteriores a la obra.",
  urlPublica: "",
};

type Env = Record<string, string | undefined>;

function pick(env: Env, name: string, fallback: string): string {
  const v = env[name]?.trim();
  return v ? v : fallback;
}

function days(env: Env, fallback: number): number {
  const n = Number(env.COTI_VIGENCIA_DIAS);
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : fallback;
}

function baseUrl(env: Env): string {
  const raw = env.COTI_URL_PUBLICA?.trim() || env.RAILWAY_PUBLIC_DOMAIN?.trim() || "";
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

/** Perfil vigente: valores por defecto con lo que haya en el entorno por encima. */
export function getBusiness(env: Env = process.env): BusinessProfile {
  const d = DEFAULT_BUSINESS;
  return {
    nombre: pick(env, "COTI_NEGOCIO_NOMBRE", d.nombre),
    responsable: pick(env, "COTI_NEGOCIO_RESPONSABLE", d.responsable),
    telefono: pick(env, "COTI_NEGOCIO_TELEFONO", d.telefono),
    ciudad: pick(env, "COTI_NEGOCIO_CIUDAD", d.ciudad),
    rfc: pick(env, "COTI_NEGOCIO_RFC", d.rfc),
    correo: pick(env, "COTI_NEGOCIO_CORREO", d.correo),
    vigenciaDias: days(env, d.vigenciaDias),
    condicionesPago: pick(env, "COTI_CONDICIONES_PAGO", d.condicionesPago),
    garantia: pick(env, "COTI_GARANTIA", d.garantia),
    urlPublica: baseUrl(env),
  };
}
