import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseQuota, securityConfig } from "@/lib/security/config";
import { clientIp, normalizeIp } from "@/lib/security/client-ip";
import { MemoryRateStore } from "@/lib/security/rate-limit";
import { classify, isCrossSiteWrite } from "@/lib/security/request-policy";
import { proxy } from "@/proxy";

describe("MemoryRateStore", () => {
  it("lets through up to the limit and then answers with Retry-After", () => {
    const s = new MemoryRateStore();
    const t0 = 1_000_000_000_000;
    for (let i = 0; i < 5; i++) expect(s.hitSync("ip", 5, 60_000, t0 + i).ok).toBe(true);
    const r = s.hitSync("ip", 5, 60_000, t0 + 10);
    expect(r.ok).toBe(false);
    expect(r.retryAfter).toBeGreaterThanOrEqual(1);
    expect(r.retryAfter).toBeLessThanOrEqual(60);
  });

  it("each key has its own counter", () => {
    const s = new MemoryRateStore();
    expect(s.hitSync("a", 1, 60_000, 0).ok).toBe(true);
    expect(s.hitSync("a", 1, 60_000, 1).ok).toBe(false);
    expect(s.hitSync("b", 1, 60_000, 1).ok).toBe(true);
  });

  it("sliding window: the previous window weighs in and there is no double burst at the edge", () => {
    const s = new MemoryRateStore();
    const w = 60_000;
    const start = 10 * w;
    for (let i = 0; i < 10; i++) s.hitSync("k", 10, w, start + w - 100);
    // Just after the new window starts, the previous one weighs almost fully.
    expect(s.hitSync("k", 10, w, start + w + 10).ok).toBe(false);
    // Halfway through the window, half already fits.
    let ok = 0;
    for (let i = 0; i < 10; i++) if (s.hitSync("k", 10, w, start + w + w / 2).ok) ok++;
    expect(ok).toBe(5);
    // Two windows later, everything is free.
    expect(s.hitSync("k", 10, w, start + 3 * w).ok).toBe(true);
  });

  it("limit 0 blocks everything", () => {
    expect(new MemoryRateStore().hitSync("x", 0, 1000, 0).ok).toBe(false);
  });

  it("cleans up old keys so it does not grow endlessly", () => {
    const s = new MemoryRateStore(100);
    for (let i = 0; i < 1000; i++) s.hitSync(`ip-${i}`, 5, 1000, i * 10);
    expect(s.size).toBeLessThanOrEqual(101);
  });
});

describe("parseQuota and securityConfig", () => {
  it("reads limit/seconds and falls back to the default if invalid", () => {
    const fb = { limit: 1, windowMs: 1000 };
    expect(parseQuota("8/600", fb)).toEqual({ limit: 8, windowMs: 600_000 });
    expect(parseQuota(" 100 / 60 ", fb)).toEqual({ limit: 100, windowMs: 60_000 });
    expect(parseQuota("abc", fb)).toBe(fb);
    expect(parseQuota("5/0", fb)).toBe(fb);
    expect(parseQuota(undefined, fb)).toBe(fb);
  });

  it("production defaults", () => {
    const c = securityConfig({ NODE_ENV: "production" });
    expect(c.trustProxy).toBe(true);
    expect(c.rate.create).toEqual({ limit: 8, windowMs: 600_000 });
    expect(c.agent).toMatchObject({ maxPerBusinessDay: 30, maxPerHour: 40, maxPerDay: 300, concurrency: 2 });
    expect(c.rate.access).toEqual({ limit: 20, windowMs: 600_000 });
  });

  it("outside production it does not trust the proxy headers unless asked", () => {
    expect(securityConfig({ NODE_ENV: "development" }).trustProxy).toBe(false);
    expect(securityConfig({ NODE_ENV: "development", COTI_TRUST_PROXY: "true" }).trustProxy).toBe(true);
    expect(securityConfig({ NODE_ENV: "production", COTI_TRUST_PROXY: "false" }).trustProxy).toBe(false);
  });
});

describe("clientIp", () => {
  const h = (o: Record<string, string>) => new Headers(o);

  it("without a trusted proxy it ignores the headers (they cannot be forged)", () => {
    expect(clientIp(h({ "x-forwarded-for": "1.2.3.4" }), false)).toBe("direct");
  });

  it("prefers x-real-ip and otherwise the first value of x-forwarded-for", () => {
    expect(clientIp(h({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.2.3.4" }), true)).toBe("9.9.9.9");
    expect(clientIp(h({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }), true)).toBe("1.2.3.4");
    expect(clientIp(h({}), true)).toBe("unknown");
    expect(clientIp(h({ "x-forwarded-for": "basura" }), true)).toBe("unknown");
  });

  it("with a proxy's own header it ignores the ones the visitor can write", () => {
    const { ipHeader } = securityConfig({ COTI_CABECERA_IP: "CF-Connecting-IP" });
    const fake = { "x-real-ip": "6.6.6.6", "x-forwarded-for": "6.6.6.7, 9.9.9.9" };
    expect(clientIp(h({ ...fake, "cf-connecting-ip": "9.9.9.9" }), true, ipHeader)).toBe("9.9.9.9");
    expect(clientIp(h(fake), true, ipHeader)).toBe("unknown");
    expect(securityConfig({}).ipHeader).toBeUndefined();
  });

  it("normalizes IPv4 with port, mapped IPv4 and IPv6 by /64", () => {
    expect(normalizeIp("1.2.3.4:5678")).toBe("1.2.3.4");
    expect(normalizeIp("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(normalizeIp("999.1.1.1")).toBeNull();
    expect(normalizeIp("2001:db8:aa:bb:1:2:3:4")).toBe("2001:db8:aa:bb::/64");
    expect(normalizeIp("[2001:db8:aa:bb::ff]:443")).toBe("2001:db8:aa:bb::/64");
    expect(normalizeIp("2001:db8:aa:bb::1")).toBe(normalizeIp("2001:db8:aa:bb:ffff::2"));
  });
});

describe("classify", () => {
  it("separates create, write, read and pages; /api/health and OPTIONS are not limited", () => {
    expect(classify("POST", "/api/quotes")).toBe("create");
    expect(classify("POST", "/api/catalogo/leer")).toBe("create");
    expect(classify("POST", "/api/catalogo/importar")).toBe("write");
    expect(classify("POST", "/api/acceso/codigo")).toBe("access");
    expect(classify("POST", "/api/acceso/entrar")).toBe("access");
    expect(classify("POST", "/api/acceso/salir")).toBe("write");
    expect(classify("POST", "/api/pagar/abc/aceptar")).toBe("write");
    expect(classify("POST", "/api/pagar/abc/extras/x/aceptar")).toBe("write");
    expect(classify("PATCH", "/api/quotes/abc")).toBe("write");
    expect(classify("PUT", "/api/quotes/abc")).toBe("write");
    expect(classify("GET", "/api/quotes")).toBe("read");
    expect(classify("GET", "/api/quotes/abc/pdf")).toBe("read");
    expect(classify("GET", "/cotizacion/abc/opengraph-image")).toBe("read");
    expect(classify("GET", "/")).toBe("page");
    expect(classify("GET", "/api/health")).toBeNull();
    expect(classify("OPTIONS", "/api/quotes")).toBeNull();
  });
});

describe("isCrossSiteWrite", () => {
  const h = (o: Record<string, string>) => new Headers(o);

  it("reads are never blocked", () => {
    expect(isCrossSiteWrite("GET", h({ origin: "https://evil.example" }))).toBe(false);
  });

  it("blocks writes with an Origin from another site or null", () => {
    expect(isCrossSiteWrite("POST", h({ origin: "https://evil.example", host: "coti.app" }))).toBe(true);
    expect(isCrossSiteWrite("PATCH", h({ origin: "null", host: "coti.app" }))).toBe(true);
    expect(isCrossSiteWrite("POST", h({ "sec-fetch-site": "cross-site" }))).toBe(true);
  });

  it("lets the same host through (also behind a proxy) and the allowed origins", () => {
    expect(isCrossSiteWrite("POST", h({ origin: "https://coti.app", host: "coti.app" }))).toBe(false);
    expect(
      isCrossSiteWrite("POST", h({ origin: "https://coti.app", host: "localhost:3000", "x-forwarded-host": "coti.app" }))
    ).toBe(false);
    expect(isCrossSiteWrite("POST", h({ origin: "https://socio.example", host: "coti.app" }), ["https://socio.example"])).toBe(
      false
    );
    // Without Origin (curl or server to server): it passes and the rate limit takes care of it.
    expect(isCrossSiteWrite("POST", h({}))).toBe(false);
  });
});

describe("proxy", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    vi.stubEnv("COTI_TRUST_PROXY", "true");
    vi.stubEnv("COTI_RATE_CREATE", "2/600");
    vi.stubEnv("COTI_RATE_READ", "3/60");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    process.env = saved;
  });

  const req = (method: string, path: string, headers: Record<string, string> = {}) =>
    new NextRequest(`http://localhost:3000${path}`, { method, headers });

  it("answers 429 with Retry-After and a message in Spanish when the create limit is exceeded", async () => {
    const ip = { "x-forwarded-for": "203.0.113.7" };
    expect((await proxy(req("POST", "/api/quotes", ip))).status).toBe(200);
    expect((await proxy(req("POST", "/api/quotes", ip))).status).toBe(200);
    const res = await proxy(req("POST", "/api/quotes", ip));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await res.json()).error).toMatch(/espera/i);
    // Another IP is not affected.
    expect((await proxy(req("POST", "/api/quotes", { "x-forwarded-for": "203.0.113.8" }))).status).toBe(200);
  });

  it("reads have their own limit, looser", async () => {
    const ip = { "x-forwarded-for": "198.51.100.1" };
    for (let i = 0; i < 3; i++) expect((await proxy(req("GET", "/api/quotes", ip))).status).toBe(200);
    expect((await proxy(req("GET", "/api/quotes", ip))).status).toBe(429);
  });

  it("signing in has its own limit against attempts to guess the code", async () => {
    vi.stubEnv("COTI_RATE_ACCESS", "2/600");
    const ip = { "x-forwarded-for": "198.51.100.9" };
    for (let i = 0; i < 2; i++) expect((await proxy(req("POST", "/api/acceso/entrar", ip))).status).toBe(200);
    expect((await proxy(req("POST", "/api/acceso/codigo", ip))).status).toBe(429);
  });

  it("the PostHog proxy gets neither the session nor the quote link", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const res = await proxy(
      req("POST", "/ingest/e/", { cookie: "coti.session_token=x", referer: `https://coti.example/pagar/${id}` })
    );
    // Next forwards only the headers listed here.
    expect(res.headers.get("x-middleware-override-headers")?.split(",")).not.toContain("cookie");
    expect(res.headers.get("x-middleware-request-referer")).toBe("https://coti.example/");
  });

  it("/api/health is never limited", async () => {
    vi.stubEnv("COTI_RATE_READ", "0/60");
    for (let i = 0; i < 5; i++) expect((await proxy(req("GET", "/api/health"))).status).toBe(200);
  });

  it("blocks with 403 a PATCH from another site", async () => {
    const res = await proxy(
      req("PATCH", "/api/quotes/abc", { origin: "https://evil.example", host: "localhost:3000" })
    );
    expect(res.status).toBe(403);
  });
});

describe("MemoryRateStore: pruning respects each key's window", () => {
  it("500 visits of 1 min do not erase the create counter (10 min)", () => {
    const store = new MemoryRateStore();
    const t0 = 1_000_000_000_000;
    const create = 10 * 60_000;
    for (let i = 0; i < 8; i++) expect(store.hitSync("create:1.1.1.1", 8, create, t0).ok).toBe(true);
    // Two minutes later, many visits from another IP trigger the pruning.
    for (let i = 0; i < 600; i++) store.hitSync(`page:2.2.2.${i % 200}`, 10_000, 60_000, t0 + 2 * 60_000);
    expect(store.hitSync("create:1.1.1.1", 8, create, t0 + 2 * 60_000).ok).toBe(false);
  });
});
