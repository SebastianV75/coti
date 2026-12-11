import type { NextConfig } from "next";
import { headerRules } from "./lib/security/headers";

const nextConfig: NextConfig = {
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
