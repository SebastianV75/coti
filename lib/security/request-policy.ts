import type { Quota, SecurityConfig } from "./config";

/**
 * Which limit applies to each request. No Node dependencies: the middleware uses it.
 */

export type Bucket = "create" | "access" | "write" | "read" | "page";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Routes that are never limited or blocked (hosting health check). */
const EXEMPT = [/^\/api\/health\/?$/];

/** Images generated on the server: they cost CPU like an API read. */
const GENERATED_ASSET = /\/(opengraph-image|twitter-image|apple-icon|icon)(?:[-.\w]*)?$/;

export function isExempt(pathname: string): boolean {
  return EXEMPT.some((re) => re.test(pathname));
}

export function classify(method: string, pathname: string): Bucket | null {
  const m = method.toUpperCase();
  if (isExempt(pathname) || m === "OPTIONS") return null;
  // Everything that spends AI: making a quote and reading prices from a photo or a dictation.
  if (m === "POST" && /^\/api\/(quotes|catalogo\/leer)\/?$/.test(pathname)) return "create";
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
    "Vas muy rápido: usaste la IA varias veces seguidas. Espera unos minutos y vuelve a intentarlo.",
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
 * true if a write (POST, PATCH…) comes from another site: protects against CSRF
 * (a form or fetch from another page that changes statuses or spends AI).
 * The Origin is compared with the host the request arrived at and with the
 * `allowedOrigins` list. Without Origin (curl, server to server) it is let through and
 * the rate limit takes care of it.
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
