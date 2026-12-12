import { readSavedBusiness, type SavedBusiness } from "./business-store";

/**
 * Perfil único del negocio que emite las cotizaciones. Prioridad de cada dato:
 * lo guardado desde la app (`negocio.json`, ver lib/business-store.ts) > variable de
 * entorno (COTI_NEGOCIO_NOMBRE, COTI_NEGOCIO_TELEFONO, etc.) > valor por defecto de la demo.
 */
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
  giro: "",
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

/**
 * Perfil vigente: lo guardado desde la app, luego el entorno, luego los valores por defecto.
 * `saved` se lee de `negocio.json` (lectura síncrona con caché por huella del archivo).
 */
export function getBusiness(env: Env = process.env, saved: SavedBusiness = readSavedBusiness()): BusinessProfile {
  const d = DEFAULT_BUSINESS;
  return {
    nombre: saved.nombre ?? pick(env, "COTI_NEGOCIO_NOMBRE", d.nombre),
    responsable: saved.responsable ?? pick(env, "COTI_NEGOCIO_RESPONSABLE", d.responsable),
    telefono: saved.telefono ?? pick(env, "COTI_NEGOCIO_TELEFONO", d.telefono),
    ciudad: saved.ciudad ?? pick(env, "COTI_NEGOCIO_CIUDAD", d.ciudad),
    giro: saved.giro ?? pick(env, "COTI_NEGOCIO_GIRO", d.giro),
    rfc: pick(env, "COTI_NEGOCIO_RFC", d.rfc),
    correo: pick(env, "COTI_NEGOCIO_CORREO", d.correo),
    vigenciaDias: saved.vigenciaDias ?? days(env, d.vigenciaDias),
    condicionesPago: saved.condicionesPago ?? pick(env, "COTI_CONDICIONES_PAGO", d.condicionesPago),
    garantia: saved.garantia ?? pick(env, "COTI_GARANTIA", d.garantia),
    urlPublica: baseUrl(env),
  };
}
