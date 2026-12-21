import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { headerRules } from "@/lib/security/headers";
import { GUIDES } from "@/lib/guides";
import { guideJsonLd, landingJsonLd, pageMetadata, safeJson, sitemapUrls } from "@/lib/seo";

const URL_ONLY = { COTI_URL_PUBLICA: "https://coti.ejemplo.mx/" };
const LEGAL = {
  COTI_RESPONSABLE: "Ana Ruiz",
  COTI_RESPONSABLE_DOMICILIO: "Calle 1, Guadalajara",
  COTI_RESPONSABLE_CORREO: "hola@ejemplo.mx",
};

afterEach(() => vi.unstubAllEnvs());

describe("sitemap and robots", () => {
  it("lists public pages with absolute URLs, and the legal ones only when they are indexable", () => {
    const base = ["https://coti.ejemplo.mx", "https://coti.ejemplo.mx/ayuda", "https://coti.ejemplo.mx/entrar", "https://coti.ejemplo.mx/guias", ...Object.values(GUIDES).map((g) => `https://coti.ejemplo.mx${g.path}`)];
    expect(sitemapUrls(URL_ONLY)).toEqual(base);
    expect(sitemapUrls({ ...URL_ONLY, ...LEGAL })).toEqual([
      ...base,
      "https://coti.ejemplo.mx/privacidad",
      "https://coti.ejemplo.mx/terminos",
    ]);
  });

  it("read the public URL when they answer; without it there are no relative URLs", () => {
    vi.stubEnv("COTI_URL_PUBLICA", "https://coti.ejemplo.mx");
    expect(robots()).toEqual({ rules: { userAgent: "*", allow: "/" }, sitemap: "https://coti.ejemplo.mx/sitemap.xml" });
    expect(sitemap()[0]).toEqual({ url: "https://coti.ejemplo.mx" });
    vi.stubEnv("COTI_URL_PUBLICA", "");
    expect(robots()).not.toHaveProperty("sitemap");
    expect(sitemap()).toEqual([]);
  });
});

describe("pageMetadata", () => {
  const page = { path: "/ayuda", title: "Ayuda", description: "Cómo se usa." };

  it("gives the page its canonical and an Open Graph that keeps the image", () => {
    const m = pageMetadata(page);
    expect(m.alternates).toEqual({ canonical: "/ayuda" });
    expect(m.robots).toBeUndefined();
    expect(m.openGraph).toMatchObject({ url: "/ayuda", siteName: "Coti", locale: "es_MX", type: "website" });
    expect(m.openGraph?.images).toMatchObject([{ url: "/opengraph-image", width: 1200, height: 630 }]);
  });

  it("a page out of the index has no canonical", () => {
    const m = pageMetadata({ ...page, index: false });
    expect(m.robots).toEqual({ index: false });
    expect(m).not.toHaveProperty("alternates");
  });
});

describe("landingJsonLd", () => {
  it("names the site and describes the free app, without ratings", () => {
    const [site, app] = JSON.parse(landingJsonLd(URL_ONLY)!)["@graph"];
    expect(site).toMatchObject({ "@type": "WebSite", name: "Coti", url: "https://coti.ejemplo.mx" });
    expect(app).toMatchObject({ "@type": "WebApplication", offers: { price: 0, priceCurrency: "MXN" } });
    expect(app).not.toHaveProperty("aggregateRating");
    expect(landingJsonLd({})).toBeNull();
  });

  it("the JSON cannot close its script", () => {
    const text = safeJson({ a: "</script><script>alert(1)</script>" });
    expect(text).not.toContain("<");
    expect(JSON.parse(text).a).toBe("</script><script>alert(1)</script>");
  });
});

describe("X-Robots-Tag", () => {
  it("covers the API (with the PDF), the private links and the design system, and nothing public", () => {
    const sources = headerRules({ NODE_ENV: "production" })
      .filter((r) => r.headers.some((h) => h.key === "X-Robots-Tag" && h.value.includes("noindex")))
      .map((r) => r.source);
    expect(sources).toEqual(["/api/:path*", "/pagar/:path*", "/cotizacion/:path*", "/sistema"]);
  });
});

describe("guideJsonLd", () => {
  it("places the guide under /guias with absolute URLs, and is left out without a public URL", () => {
    const items = JSON.parse(guideJsonLd(GUIDES.format, URL_ONLY)!).itemListElement;
    expect(items.map((i: { position: number; item: string }) => [i.position, i.item])).toEqual([
      [1, "https://coti.ejemplo.mx/guias"],
      [2, "https://coti.ejemplo.mx/guias/formato-de-cotizacion"],
    ]);
    expect(guideJsonLd(GUIDES.format, {})).toBeNull();
  });
});
