import type { MetadataRoute } from "next";
import { origin } from "@/lib/catalogue-seed";
import { isLocal } from "@/lib/hb-server";
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  if (isLocal() || process.env.VERCEL_ENV === "preview")
    return { rules: { userAgent: "*", disallow: ["/", "/api/media/"] } };
  return {
    rules: { userAgent: "*", allow: ["/", "/api/media/"], disallow: ["/admin", "/api/", "/*?*hbPreview="] },
    sitemap: origin + "/sitemap.xml",
  };
}
