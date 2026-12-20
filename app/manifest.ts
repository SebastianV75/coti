import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Coti — cotizaciones en un dos por tres",
    short_name: "Coti",
    description: "Cotiza con fotos y voz usando tus precios, y manda la cotización por WhatsApp.",
    // Stable identity: the installed app stays the same one even if start_url changes.
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3f1eb",
    theme_color: "#f3f1eb",
    lang: "es-MX",
    dir: "ltr",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/brand/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/icono-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long press on the installed icon: straight to quoting, the most frequent thing.
    shortcuts: [
      {
        name: "Nueva cotización",
        short_name: "Nueva",
        url: "/nueva",
        icons: [{ src: "/brand/icono-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
