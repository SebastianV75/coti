import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Whisper (onnxruntime + sharp) son binarios nativos: se cargan desde node_modules en el servidor
  // y nunca entran al bundle de las rutas ni al del navegador.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "onnxruntime-web", "sharp"],
  poweredByHeader: false,
  // Las imágenes para compartir leen las fuentes de assets/fonts con fs.
  outputFileTracingIncludes: { "/**": ["./assets/fonts/*.ttf"] },
  experimental: {
    serverActions: { bodySizeLimit: "25mb" },
  },
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET,PATCH,OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type" },
        ],
      },
    ];
  },
};

export default nextConfig;
