import type { Metadata } from "next";
import { publicUrl } from "./business";
import { GUIDES, type Guide } from "./guides";
import { contactName } from "./legal";

type Env = Record<string, string | undefined>;

export const LANDING = {
  title: "Coti: app de cotizaciones para oficios, por WhatsApp",
  description:
    "Toma fotos, graba una nota de voz y Coti arma la cotización con tus precios. Mándala por WhatsApp con PDF. Para plomeros, electricistas, pintores y albañiles.",
};

export const OG_ALT = "Coti — cotizaciones en un dos por tres";

/** Open Graph fields every page shares. A page's `openGraph` replaces the layout's, so both use this. */
export const OG_BASE = { siteName: "Coti", locale: "es_MX", type: "website" } as const;

/** Pages for search engines. Add a new public page here and give it `pageMetadata`. */
const PUBLIC_PATHS = ["/", "/ayuda", "/entrar", "/guias", ...Object.values(GUIDES).map((g) => g.path)];
/** noindex while the responsible party's details are missing (lib/legal.ts). */
const LEGAL_PATHS = ["/privacidad", "/terminos"];

/** Absolute URLs of the sitemap. Empty without COTI_URL_PUBLICA: a sitemap cannot carry relative URLs. */
export function sitemapUrls(env: Env = process.env): string[] {
  const base = publicUrl(env);
  if (!base) return [];
  return [...PUBLIC_PATHS, ...(contactName(env) ? LEGAL_PATHS : [])].map((p) => (p === "/" ? base : base + p));
}

/**
 * Metadata of a public page: its own canonical and a complete Open Graph. Never put the canonical
 * in the layout: private pages would inherit it. `index: false` leaves out the canonical.
 */
export function pageMetadata({
  path,
  title,
  description,
  absoluteTitle = false,
  index = true,
}: {
  path: string;
  title: string;
  description: string;
  /** Without the "· Coti" of the layout, when the title already names the app. */
  absoluteTitle?: boolean;
  index?: boolean;
}): Metadata {
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    openGraph: {
      ...OG_BASE,
      title,
      description,
      url: path,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: OG_ALT, type: "image/png" }],
    },
    ...(index ? { alternates: { canonical: path } } : { robots: { index: false } }),
  };
}

/**
 * JSON-LD of the landing page, ready for a <script>. WebSite gives Google the site name; WebApplication
 * only describes the app (its rich result requires ratings, and Coti has none). Null without a public URL.
 */
export function landingJsonLd(env: Env = process.env): string | null {
  const url = publicUrl(env);
  if (!url) return null;
  return safeJson({
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", name: "Coti", url, inLanguage: "es-MX" },
      {
        "@type": "WebApplication",
        name: "Coti",
        url,
        description: LANDING.description,
        inLanguage: "es-MX",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        offers: { "@type": "Offer", price: 0, priceCurrency: "MXN" },
      },
    ],
  });
}

/** JSON-LD of a guide's place in the site (Guías > guide), ready for a <script>. Null without a public URL. */
export function guideJsonLd(guide: Guide, env: Env = process.env): string | null {
  const url = publicUrl(env);
  if (!url) return null;
  return safeJson({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Guías", item: `${url}/guias` },
      { "@type": "ListItem", position: 2, name: guide.title, item: url + guide.path },
    ],
  });
}

/** JSON that cannot close the <script> that carries it. */
export function safeJson(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
