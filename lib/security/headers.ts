/**
 * Security headers for `next.config.ts` → `headers()`.
 * They are evaluated at build time (`next build`): changing a variable here requires a rebuild.
 */

type Header = { key: string; value: string };
type HeaderRule = { source: string; headers: Header[] };

/** Other sites that can show Coti in an iframe, separated by space or comma. By default, none. */
export function frameAncestors(env: Record<string, string | undefined> = process.env): string[] {
  return env.COTI_FRAME_ANCESTORS?.split(/[\s,]+/).filter(Boolean) ?? [];
}

/**
 * CSP compatible with the Next App Router without nonces: Next injects inline scripts to
 * hydrate, which is why script-src has 'unsafe-inline'. React escapes all the text
 * that comes from the user or the AI, and dangerouslySetInnerHTML only carries our own constants
 * (the sidebar script in app/layout.tsx and the JSON-LD of lib/seo.ts), so the
 * XSS risk is left in what the CSP does close: scripts and connections to other domains,
 * plugins, <base> and form submission to other sites.
 */
export function contentSecurityPolicy(opts: { dev?: boolean; frameAncestors?: string[] } = {}): string {
  const ancestors = ["'self'", ...(opts.frameAncestors ?? [])];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(opts.dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    // Photo preview (blob:) and inline images (data:).
    "img-src": ["'self'", "data:", "blob:"],
    // Play the voice note just recorded.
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

/** Microphone and camera only for the site itself (/nueva records the voice note). */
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

/**
 * What must not reach search engines, whatever its type: the API (with the quote PDF), the client and
 * owner links with their images, and the design system. Do not block them in robots.txt: the crawler
 * could not read this header, nor WhatsApp the preview.
 */
const NOINDEX_SOURCES = ["/api/:path*", "/pagar/:path*", "/cotizacion/:path*", "/sistema"];

export function headerRules(env: Record<string, string | undefined> = process.env): HeaderRule[] {
  const dev = env.NODE_ENV !== "production";
  const csp = contentSecurityPolicy({ dev, frameAncestors: frameAncestors(env) });
  return [
    {
      // Sample photo and note on the landing page: they almost never change, and Next sends them without cache.
      source: "/ejemplo/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }],
    },
    {
      // Everything but the API carries CSP (a PDF or JSON does not need it and some PDF viewers fail with it).
      source: "/((?!api/).*)",
      headers: [...baseSecurityHeaders(), { key: "Content-Security-Policy", value: csp }],
    },
    {
      // The notifications service worker: the browser checks on every visit whether it changed.
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache" }],
    },
    {
      // No CORS: the whole API requires the session, which does not travel from another site.
      source: "/api/:path*",
      headers: baseSecurityHeaders(),
    },
    ...NOINDEX_SOURCES.map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] })),
  ];
}
