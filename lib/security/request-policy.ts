import type { Quota, SecurityConfig } from "./config";

/**
 * Qué límite aplica a cada solicitud. Sin dependencias de Node: lo usa el middleware.
 */

export type Bucket = "create" | "access" | "write" | "read" | "page";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Rutas que nunca se limitan ni se bloquean (chequeo de salud del hosting). */
const EXEMPT = [/^\/api\/health\/?$/];

/** Imágenes generadas en el servidor: cuestan CPU como una lectura de la API. */
const GENERATED_ASSET = /\/(opengraph-image|twitter-image|apple-icon|icon)(?:[-.\w]*)?$/;

export function isExempt(pathname: string): boolean {
  return EXEMPT.some((re) => re.test(pathname));
}

export function classify(method: string, pathname: string): Bucket | null {
  const m = method.toUpperCase();
  if (isExempt(pathname) || m === "OPTIONS") return null;
  if (m === "POST" && /^\/api\/quotes\/?$/.test(pathname)) return "create";
  if (!SAFE_METHODS.has(m) && /^\/api\/acceso\/(codigo|entrar)\/?$/.test(pathname)) return "access";
  if (!SAFE_METHODS.has(m)) return "write";
  if (pathname.startsWith("/api/") || GENERATED_ASSET.test(pathname)) return "read";
  return "page";
}

export function quotaFor(bucket: Bucket, cfg: SecurityConfig): Quota {
  return cfg.rate[bucket];
}

export const LIMIT_MESSAGE: Record<Bucket, string> = {
  create:
    "Vas muy rápido: ya armaste varias cotizaciones seguidas. Espera unos minutos y vuelve a intentarlo.",
  access: "Demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.",
  write: "Demasiados cambios seguidos. Espera un momento y vuelve a intentarlo.",
  read: "Demasiadas solicitudes seguidas. Espera un momento y vuelve a intentarlo.",
  page: "Demasiadas solicitudes seguidas. Espera un momento y vuelve a cargar la página.",
};

export const CROSS_SITE_MESSAGE = "Esta acción solo se puede hacer desde Coti.";

function firstHost(value: string | null): string | null {
  const v = value?.split(",")[0]?.trim().toLowerCase();
  return v || null;
}

/**
 * true si una escritura (POST, PATCH…) viene de otro sitio: protege contra CSRF
 * (un formulario o fetch desde otra página que cambie estados o gaste IA).
 * Se compara el Origin con el host al que llegó la solicitud y con la lista
 * `allowedOrigins`. Sin Origin (curl, servidor a servidor) se deja pasar y
 * el límite de tasa se encarga.
 */
export function isCrossSiteWrite(method: string, headers: Headers, allowedOrigins: readonly string[] = []): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;

  const origin = headers.get("origin");
  if (origin) {
    if (origin === "null") return true;
    let originHost: string;
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      return true;
    }
    const hosts = [firstHost(headers.get("x-forwarded-host")), firstHost(headers.get("host"))];
    if (hosts.includes(originHost)) return false;
    return !allowedOrigins.some((o) => o.replace(/\/+$/, "").toLowerCase() === origin.toLowerCase());
  }
  return headers.get("sec-fetch-site") === "cross-site";
}

export function allowedOrigins(env: Record<string, string | undefined> = process.env): string[] {
  return (env.COTI_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
