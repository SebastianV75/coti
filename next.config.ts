import type { NextConfig } from "next";
import { headerRules } from "./lib/security/headers";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: { bodySizeLimit: "25mb" },
  },
  // Seguridad y CORS (solo lecturas desde otros orígenes): lib/security/headers.ts
  async headers() {
    return headerRules();
  },
};

export default nextConfig;
