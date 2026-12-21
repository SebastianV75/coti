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
 * First barrier: blocks writes from other sites (CSRF)
 * and limits the rate per IP. Stricter for creating quotes (spends AI), looser
 * for reads. The global spending cap and the agent's concurrency live
 * in the route (lib/security/agent-guard.ts), because they need to know when the run ends.
 */

// One instance per process. For several instances, replace it with a RateStore backed by Redis.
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
  // The PostHog proxy (next.config.ts) does not carry the session or spend the app's limits.
  if (pathname.startsWith("/ingest/")) {
    const headers = new Headers(req.headers);
    headers.delete("cookie");
    headers.delete("authorization");
    // The page URL carries the quote id, which opens the client's link: only the origin goes out.
    const site = headers.get("referer")?.match(/^https?:\/\/[^/?#]+/)?.[0];
    if (site) headers.set("referer", `${site}/`);
    else headers.delete("referer");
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
  // Everything but static files (Next serves them at no cost). /ingest goes in full, also
  // what looks like a file, so that no request to PostHog goes out with the cookie.
  matcher: [
    "/ingest/:path*",
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|webmanifest|woff2?)$).*)",
  ],
};
