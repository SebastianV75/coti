import type { MetadataRoute } from "next";
import { sitemapUrls } from "@/lib/seo";

// COTI_URL_PUBLICA and the legal details exist when the server runs, not when the image is built.
export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapUrls().map((url) => ({ url }));
}
