import type { MetadataRoute } from "next";
import { getSite, publicPaths } from "@/lib/site";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = await getSite();
  return publicPaths(site).map((path) => ({
    url: site.brand.url + path,
    ...(site.changes[path] ? { lastModified: site.changes[path] } : {}),
  }));
}
