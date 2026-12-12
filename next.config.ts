import type { NextConfig } from "next";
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
  },
  // Seguridad y CORS (solo lecturas desde otros orígenes): lib/security/headers.ts
  async headers() {
    return headerRules();
  },
};

export default nextConfig;
