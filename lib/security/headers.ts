/**
 * Cabeceras de seguridad para `next.config.ts` → `headers()`.
 * Se evalúan al construir (`next build`): cambiar una variable de aquí pide reconstruir.
 */

type Header = { key: string; value: string };
type HeaderRule = { source: string; headers: Header[] };

/** Otros sitios que pueden mostrar Coti en un iframe, separados por espacio o coma. Por defecto, ninguno. */
export function frameAncestors(env: Record<string, string | undefined> = process.env): string[] {
  return env.COTI_FRAME_ANCESTORS?.split(/[\s,]+/).filter(Boolean) ?? [];
}

/**
 * CSP compatible con Next App Router sin nonces: Next mete scripts en línea para
 * hidratar, por eso script-src lleva 'unsafe-inline'. React escapa todo el texto
 * que viene del usuario o de la IA, y no hay dangerouslySetInnerHTML, así que el
 * riesgo de XSS queda en lo que la CSP sí cierra: scripts y conexiones a otros dominios,
 * plugins, <base> y envío de formularios afuera.
 */
export function contentSecurityPolicy(opts: { dev?: boolean; frameAncestors?: string[] } = {}): string {
  const ancestors = ["'self'", ...(opts.frameAncestors ?? [])];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(opts.dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    // Vista previa de las fotos (blob:) e imágenes en línea (data:).
    "img-src": ["'self'", "data:", "blob:"],
    // Reproducir la nota de voz recién grabada.
    "media-src": ["'self'", "blob:"],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...(opts.dev ? ["ws:", "wss:"] : [])],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ancestors,
  };
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(" ")}`)
    .join("; ");
}

/** Micrófono y cámara solo para el propio sitio (/nueva graba la nota de voz). */
export const PERMISSIONS_POLICY = [
  "microphone=(self)",
  "camera=(self)",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "hid=()",
  "midi=()",
].join(", ");

export function baseSecurityHeaders(): Header[] {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
  ];
}

export function headerRules(env: Record<string, string | undefined> = process.env): HeaderRule[] {
  const dev = env.NODE_ENV !== "production";
  const csp = contentSecurityPolicy({ dev, frameAncestors: frameAncestors(env) });
  return [
    {
      // Foto y nota de ejemplo de la portada: casi nunca cambian, y Next las manda sin caché.
      source: "/ejemplo/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }],
    },
    {
      // Todo menos la API lleva CSP (un PDF o JSON no la necesita y algunos visores de PDF fallan con ella).
      source: "/((?!api/).*)",
      headers: [...baseSecurityHeaders(), { key: "Content-Security-Policy", value: csp }],
    },
    {
      // El service worker de los avisos: el navegador revisa en cada visita si cambió.
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache" }],
    },
    {
      // Sin CORS: toda la API pide la sesión, que no viaja desde otro sitio.
      source: "/api/:path*",
      headers: baseSecurityHeaders(),
    },
  ];
}
