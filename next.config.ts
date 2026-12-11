import type { NextConfig } from "next";
import { headerRules } from "./lib/security/headers";

const nextConfig: NextConfig = {
  output: "standalone",
  // Whisper (onnxruntime + sharp) son binarios nativos: se cargan desde node_modules en el servidor
  // y nunca entran al bundle de las rutas ni al del navegador.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "onnxruntime-web", "sharp"],
  poweredByHeader: false,
  experimental: {
    serverActions: { bodySizeLimit: "25mb" },
    // Con middleware, Next recorta el cuerpo a 10 MB por defecto: subir varias fotos fallaría.
    // Un poco más que MAX_BODY_BYTES (60 MB, lib/schemas.ts) para que la ruta vea el exceso y responda 413.
    middlewareClientMaxBodySize: "61mb",
  },
  // Seguridad y CORS (solo lecturas desde otros orígenes): lib/security/headers.ts
  async headers() {
    return headerRules();
  },
};

export default nextConfig;
