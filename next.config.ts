import type { NextConfig } from "next";
import { VIGENCIA_PRECARGA_S } from "./lib/client/precarga";
import { headerRules } from "./lib/security/headers";

const nextConfig: NextConfig = {
  output: "standalone",
  // Whisper (onnxruntime + sharp) son binarios nativos: se cargan desde node_modules en el servidor
  // y nunca entran al bundle de las rutas ni al del navegador.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "onnxruntime-web", "sharp"],
  poweredByHeader: false,
  // Las imágenes para compartir leen las fuentes de assets/fonts con fs.
  outputFileTracingIncludes: { "/**": ["./assets/fonts/*.ttf"] },
  experimental: {
    serverActions: { bodySizeLimit: "25mb" },
    // Con middleware, Next recorta el cuerpo a 10 MB por defecto: subir varias fotos fallaría.
    // Un poco más que MAX_BODY_BYTES (25 MB, lib/schemas.ts) para que la ruta vea el exceso y responda 413.
    middlewareClientMaxBodySize: "26mb",
    // `radix-ui` es un barril: sin esto, el Slot del botón arrastra Dialog, Popover, Select…
    // a un chunk de ~80 KB que cargaba cada página.
    optimizePackageImports: ["radix-ui"],
    // Cuánto se reutiliza una página precargada (components/Navegacion.tsx) o recién vista, para
    // que volver al tablero sea inmediato. Todo lo que cambia datos vacía esa memoria
    // (lib/client/refrescar.ts); el tope es para lo que cambia desde fuera, como un cliente que
    // acepta desde su link.
    staleTimes: { static: VIGENCIA_PRECARGA_S, dynamic: VIGENCIA_PRECARGA_S },
  },
  // PostHog por el mismo origen (instrumentation-client.ts). middleware.ts les quita la cookie.
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: "https://us-assets.i.posthog.com/static/:path*" },
      { source: "/ingest/array/:path*", destination: "https://us-assets.i.posthog.com/array/:path*" },
      { source: "/ingest/:path*", destination: "https://us.i.posthog.com/:path*" },
    ];
  },
  // Las rutas de PostHog terminan en "/": sin esto Next las redirige.
  skipTrailingSlashRedirect: true,
  // Cabeceras de seguridad: lib/security/headers.ts
  async headers() {
    return headerRules();
  },
};

export default nextConfig;
