import { cpSync } from "node:fs";
import type { NextConfig } from "next";
import { PREFETCH_TTL_S } from "./lib/client/prefetch";
import { headerRules } from "./lib/security/headers";

// Decoders for scanned PDFs (lib/client/pdf-pages.ts). pdf.js asks for them by name, so they cannot go through
// the bundler; copied from the package, they are always of the installed version.
for (const file of ["openjpeg_nowasm_fallback.js", "jbig2_nowasm_fallback.js"]) {
  cpSync(`node_modules/pdfjs-dist/wasm/${file}`, `public/pdfjs/${file}`);
}

const nextConfig: NextConfig = {
  output: "standalone",
  // Whisper (onnxruntime + sharp) are native binaries: they load from node_modules on the server
  // and never enter the route bundles or the browser bundle.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "onnxruntime-web", "sharp"],
  poweredByHeader: false,
  // `next dev` would write its own instructions into AGENTS.md on every start.
  agentRules: false,
  // Metadata always in <head>, the only place where a canonical counts. By default Next streams it into
  // <body> except for a list of bots, which does not include Googlebot.
  htmlLimitedBots: /.*/,
  // The share images read the fonts in assets/fonts with fs.
  outputFileTracingIncludes: { "/**": ["./assets/fonts/*.ttf"] },
  experimental: {
    agentUpgrade: false,
    serverActions: { bodySizeLimit: "25mb" },
    // With a proxy, Next trims the body to 10 MB by default: uploading several photos would fail.
    // A bit more than MAX_BODY_BYTES (25 MB, lib/schemas.ts) so the route sees the excess and answers 413.
    proxyClientMaxBodySize: "26mb",
    // `radix-ui` is a barrel: without this, the button's Slot drags in Dialog, Popover, Select…
    // into an ~80 KB chunk that every page loaded.
    optimizePackageImports: ["radix-ui"],
    // How long a prefetched page (components/Navigation.tsx) or a just-viewed one is reused, so
    // going back to the dashboard is instant. Everything that changes data clears that memory
    // (lib/client/refresh.ts); the cap is for what changes from outside, like a client who
    // accepts from their link.
    staleTimes: { static: PREFETCH_TTL_S, dynamic: PREFETCH_TTL_S },
  },
  // PostHog through the same origin (instrumentation-client.ts). proxy.ts strips their cookie.
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: "https://us-assets.i.posthog.com/static/:path*" },
      { source: "/ingest/array/:path*", destination: "https://us-assets.i.posthog.com/array/:path*" },
      { source: "/ingest/:path*", destination: "https://us.i.posthog.com/:path*" },
    ];
  },
  // PostHog routes end in "/": without this Next redirects them.
  skipTrailingSlashRedirect: true,
  // Security headers: lib/security/headers.ts
  async headers() {
    return headerRules();
  },
};

export default nextConfig;
