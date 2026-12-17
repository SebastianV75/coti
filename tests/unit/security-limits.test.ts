import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseQuota, securityConfig } from "@/lib/security/config";
import { clientIp, normalizeIp } from "@/lib/security/client-ip";
import { MemoryRateStore } from "@/lib/security/rate-limit";
import { classify, isCrossSiteWrite } from "@/lib/security/request-policy";
import { middleware } from "@/middleware";

describe("MemoryRateStore", () => {
  it("deja pasar hasta el límite y luego responde con Retry-After", () => {
    const s = new MemoryRateStore();
    const t0 = 1_000_000_000_000;
    for (let i = 0; i < 5; i++) expect(s.hitSync("ip", 5, 60_000, t0 + i).ok).toBe(true);
    const r = s.hitSync("ip", 5, 60_000, t0 + 10);
    expect(r.ok).toBe(false);
    expect(r.retryAfter).toBeGreaterThanOrEqual(1);
    expect(r.retryAfter).toBeLessThanOrEqual(60);
  });

  it("cada clave tiene su propio contador", () => {
    const s = new MemoryRateStore();
    expect(s.hitSync("a", 1, 60_000, 0).ok).toBe(true);
    expect(s.hitSync("a", 1, 60_000, 1).ok).toBe(false);
    expect(s.hitSync("b", 1, 60_000, 1).ok).toBe(true);
  });

  it("ventana deslizante: la ventana anterior pesa y no hay ráfaga doble en el borde", () => {
    const s = new MemoryRateStore();
    const w = 60_000;
    const start = 10 * w;
    for (let i = 0; i < 10; i++) s.hitSync("k", 10, w, start + w - 100);
    // Recién empezada la ventana nueva la anterior pesa casi completa.
    expect(s.hitSync("k", 10, w, start + w + 10).ok).toBe(false);
    // A mitad de ventana ya cabe la mitad.
    let ok = 0;
    for (let i = 0; i < 10; i++) if (s.hitSync("k", 10, w, start + w + w / 2).ok) ok++;
    expect(ok).toBe(5);
    // Dos ventanas después, todo libre.
    expect(s.hitSync("k", 10, w, start + 3 * w).ok).toBe(true);
  });

  it("límite 0 bloquea todo", () => {
    expect(new MemoryRateStore().hitSync("x", 0, 1000, 0).ok).toBe(false);
  });

  it("limpia claves viejas para no crecer sin fin", () => {
    const s = new MemoryRateStore(100);
    for (let i = 0; i < 1000; i++) s.hitSync(`ip-${i}`, 5, 1000, i * 10);
    expect(s.size).toBeLessThanOrEqual(101);
  });
});

describe("parseQuota y securityConfig", () => {
  it("lee límite/segundos y cae al valor por defecto si es inválido", () => {
    const fb = { limit: 1, windowMs: 1000 };
    expect(parseQuota("8/600", fb)).toEqual({ limit: 8, windowMs: 600_000 });
    expect(parseQuota(" 100 / 60 ", fb)).toEqual({ limit: 100, windowMs: 60_000 });
    expect(parseQuota("abc", fb)).toBe(fb);
    expect(parseQuota("5/0", fb)).toBe(fb);
    expect(parseQuota(undefined, fb)).toBe(fb);
  });

  it("valores por defecto de producción", () => {
    const c = securityConfig({ NODE_ENV: "production" });
    expect(c.trustProxy).toBe(true);
    expect(c.rate.create).toEqual({ limit: 8, windowMs: 600_000 });
    expect(c.agent).toMatchObject({ maxPerBusinessDay: 30, maxPerHour: 40, maxPerDay: 300, concurrency: 2 });
    expect(c.rate.access).toEqual({ limit: 20, windowMs: 600_000 });
  });

  it("fuera de producción no confía en las cabeceras del proxy salvo que se pida", () => {
    expect(securityConfig({ NODE_ENV: "development" }).trustProxy).toBe(false);
    expect(securityConfig({ NODE_ENV: "development", COTI_TRUST_PROXY: "true" }).trustProxy).toBe(true);
    expect(securityConfig({ NODE_ENV: "production", COTI_TRUST_PROXY: "false" }).trustProxy).toBe(false);
  });
});

describe("clientIp", () => {
  const h = (o: Record<string, string>) => new Headers(o);

  it("sin proxy de confianza ignora las cabeceras (no se pueden falsificar)", () => {
    expect(clientIp(h({ "x-forwarded-for": "1.2.3.4" }), false)).toBe("direct");
  });

  it("prefiere x-real-ip y si no, el primer valor de x-forwarded-for", () => {
    expect(clientIp(h({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.2.3.4" }), true)).toBe("9.9.9.9");
    expect(clientIp(h({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }), true)).toBe("1.2.3.4");
    expect(clientIp(h({}), true)).toBe("unknown");
    expect(clientIp(h({ "x-forwarded-for": "basura" }), true)).toBe("unknown");
  });

  it("con una cabecera propia del proxy ignora las que puede escribir el visitante", () => {
    const { ipHeader } = securityConfig({ COTI_CABECERA_IP: "CF-Connecting-IP" });
    const falsas = { "x-real-ip": "6.6.6.6", "x-forwarded-for": "6.6.6.7, 9.9.9.9" };
    expect(clientIp(h({ ...falsas, "cf-connecting-ip": "9.9.9.9" }), true, ipHeader)).toBe("9.9.9.9");
    expect(clientIp(h(falsas), true, ipHeader)).toBe("unknown");
    expect(securityConfig({}).ipHeader).toBeUndefined();
  });

  it("normaliza IPv4 con puerto, IPv4 mapeada e IPv6 por /64", () => {
    expect(normalizeIp("1.2.3.4:5678")).toBe("1.2.3.4");
    expect(normalizeIp("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(normalizeIp("999.1.1.1")).toBeNull();
    expect(normalizeIp("2001:db8:aa:bb:1:2:3:4")).toBe("2001:db8:aa:bb::/64");
    expect(normalizeIp("[2001:db8:aa:bb::ff]:443")).toBe("2001:db8:aa:bb::/64");
    expect(normalizeIp("2001:db8:aa:bb::1")).toBe(normalizeIp("2001:db8:aa:bb:ffff::2"));
  });
});

describe("classify", () => {
  it("separa crear, escribir, leer y páginas; /api/health y OPTIONS no se limitan", () => {
    expect(classify("POST", "/api/quotes")).toBe("create");
    expect(classify("POST", "/api/acceso/codigo")).toBe("access");
    expect(classify("POST", "/api/acceso/entrar")).toBe("access");
    expect(classify("POST", "/api/acceso/salir")).toBe("write");
    expect(classify("POST", "/api/pagar/abc/aceptar")).toBe("write");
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

  it("las lecturas nunca se bloquean", () => {
    expect(isCrossSiteWrite("GET", h({ origin: "https://evil.example" }))).toBe(false);
  });

  it("bloquea escrituras con Origin de otro sitio o null", () => {
    expect(isCrossSiteWrite("POST", h({ origin: "https://evil.example", host: "coti.app" }))).toBe(true);
    expect(isCrossSiteWrite("PATCH", h({ origin: "null", host: "coti.app" }))).toBe(true);
    expect(isCrossSiteWrite("POST", h({ "sec-fetch-site": "cross-site" }))).toBe(true);
  });

  it("deja pasar el mismo host (también detrás de un proxy) y los orígenes permitidos", () => {
    expect(isCrossSiteWrite("POST", h({ origin: "https://coti.app", host: "coti.app" }))).toBe(false);
    expect(
      isCrossSiteWrite("POST", h({ origin: "https://coti.app", host: "localhost:3000", "x-forwarded-host": "coti.app" }))
    ).toBe(false);
    expect(isCrossSiteWrite("POST", h({ origin: "https://socio.example", host: "coti.app" }), ["https://socio.example"])).toBe(
      false
    );
    // Sin Origin (curl o servidor a servidor): pasa y el límite de tasa se encarga.
    expect(isCrossSiteWrite("POST", h({}))).toBe(false);
  });
});

describe("middleware", () => {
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

  it("responde 429 con Retry-After y mensaje en español al pasar el límite de creación", async () => {
    const ip = { "x-forwarded-for": "203.0.113.7" };
    expect((await middleware(req("POST", "/api/quotes", ip))).status).toBe(200);
    expect((await middleware(req("POST", "/api/quotes", ip))).status).toBe(200);
    const res = await middleware(req("POST", "/api/quotes", ip));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await res.json()).error).toMatch(/espera/i);
    // Otra IP no se ve afectada.
    expect((await middleware(req("POST", "/api/quotes", { "x-forwarded-for": "203.0.113.8" }))).status).toBe(200);
  });

  it("las lecturas tienen su propio límite, más suelto", async () => {
    const ip = { "x-forwarded-for": "198.51.100.1" };
    for (let i = 0; i < 3; i++) expect((await middleware(req("GET", "/api/quotes", ip))).status).toBe(200);
    expect((await middleware(req("GET", "/api/quotes", ip))).status).toBe(429);
  });

  it("entrar tiene su propio límite contra intentos de adivinar el código", async () => {
    vi.stubEnv("COTI_RATE_ACCESS", "2/600");
    const ip = { "x-forwarded-for": "198.51.100.9" };
    for (let i = 0; i < 2; i++) expect((await middleware(req("POST", "/api/acceso/entrar", ip))).status).toBe(200);
    expect((await middleware(req("POST", "/api/acceso/codigo", ip))).status).toBe(429);
  });

  it("/api/health nunca se limita", async () => {
    vi.stubEnv("COTI_RATE_READ", "0/60");
    for (let i = 0; i < 5; i++) expect((await middleware(req("GET", "/api/health"))).status).toBe(200);
  });

  it("bloquea con 403 un PATCH desde otro sitio", async () => {
    const res = await middleware(
      req("PATCH", "/api/quotes/abc", { origin: "https://evil.example", host: "localhost:3000" })
    );
    expect(res.status).toBe(403);
  });
});

describe("MemoryRateStore: podar respeta la ventana de cada clave", () => {
  it("500 visitas de 1 min no borran el contador de crear (10 min)", () => {
    const store = new MemoryRateStore();
    const t0 = 1_000_000_000_000;
    const crear = 10 * 60_000;
    for (let i = 0; i < 8; i++) expect(store.hitSync("create:1.1.1.1", 8, crear, t0).ok).toBe(true);
    // Dos minutos después, muchas visitas de otra IP disparan la poda.
    for (let i = 0; i < 600; i++) store.hitSync(`page:2.2.2.${i % 200}`, 10_000, 60_000, t0 + 2 * 60_000);
    expect(store.hitSync("create:1.1.1.1", 8, crear, t0 + 2 * 60_000).ok).toBe(false);
  });
});
