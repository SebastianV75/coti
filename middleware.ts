import { NextResponse, type NextRequest } from "next/server";
import { securityConfig } from "@/lib/security/config";
import { clientIp } from "@/lib/security/client-ip";
import { MemoryRateStore, type RateStore } from "@/lib/security/rate-limit";
import {
  CROSS_SITE_MESSAGE,
  LIMIT_MESSAGE,
  allowedOrigins,
  classify,
  isCrossSiteWrite,
  isExempt,
  quotaFor,
} from "@/lib/security/request-policy";

/**
 * Primera barrera: bloquea escrituras desde otros sitios (CSRF)
 * y limita la tasa por IP. Más estricto para crear cotizaciones (gasta IA), más
 * suelto para lecturas. El tope global de gasto y la concurrencia del agente viven
 * en la ruta (lib/security/agent-guard.ts), porque necesitan saber cuándo termina la corrida.
 */

// Una instancia por proceso. Para varias instancias, cambiar por un RateStore con Redis.
const store: RateStore = new MemoryRateStore();

function reject(req: NextRequest, status: number, message: string, headers: Record<string, string> = {}) {
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: message }, { status, headers });
  }
  return new NextResponse(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...headers },
  });
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // El proxy de PostHog (next.config.ts) no lleva la sesión ni gasta los límites de la app.
  if (pathname.startsWith("/ingest/")) {
    const headers = new Headers(req.headers);
    headers.delete("cookie");
    headers.delete("authorization");
    return NextResponse.next({ request: { headers } });
  }
  if (isExempt(pathname)) return NextResponse.next();

  if (isCrossSiteWrite(req.method, req.headers, allowedOrigins())) {
    return reject(req, 403, CROSS_SITE_MESSAGE);
  }

  const bucket = classify(req.method, pathname);
  if (!bucket) return NextResponse.next();

  const cfg = securityConfig();
  const { limit, windowMs } = quotaFor(bucket, cfg);
  const ip = clientIp(req.headers, cfg.trustProxy, cfg.ipHeader);
  const result = await store.hit(`${bucket}:${ip}`, limit, windowMs);

  if (!result.ok) {
    return reject(req, 429, LIMIT_MESSAGE[bucket], { "Retry-After": String(result.retryAfter) });
  }
  return NextResponse.next();
}

export const config = {
  // Todo menos archivos estáticos (los sirve Next sin costo). /ingest va completo, también
  // lo que parezca archivo, para que ninguna petición a PostHog salga con la cookie.
  matcher: [
    "/ingest/:path*",
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|webmanifest|woff2?)$).*)",
  ],
};
