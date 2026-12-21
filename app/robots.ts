import type { MetadataRoute } from "next";
import { publicUrl } from "@/lib/business";

// COTI_URL_PUBLICA exists when the server runs, not when the image is built.
export const dynamic = "force-dynamic";

/** Nothing is disallowed: private pages answer noindex, and a crawler has to be able to read it. */
export default function robots(): MetadataRoute.Robots {
  const base = publicUrl();
  return {
    rules: { userAgent: "*", allow: "/" },
    ...(base && { sitemap: `${base}/sitemap.xml` }),
  };
}
