import { cache } from "react";
import { cookies, headers } from "next/headers";
import type { Metadata } from "next";
import { initial, origin, retired } from "./catalogue-seed";
import { pages } from "@/data/pages";
import { previewSection, publishedSections } from "./content-store";
import type { ProjectItem, RentalItem } from "./types";

// Hot Beam travels to venues. The cities served are not public office locations.
export const serviceArea = [
  ...["Boulder", "Denver", "Fort Collins"].map((name) => ({
    "@type": "City",
    name,
    containedInPlace: { "@type": "State", name: "Colorado" },
  })),
  { "@type": "State", name: "Colorado" },
  { "@type": "Country", name: "United States" },
];

export const getSite = cache(async () => {
  const nonce = (await headers()).get("x-hb-preview");
  const draft = nonce ? await previewSection(nonce, (await cookies()).get("hb-preview")?.value ?? "") : null;
  const sections = new Map((await publishedSections()).map((section) => [section.key, section]));
  if (draft) sections.set(draft.key, draft);
  const result = structuredClone({ ...initial, pages });
  const projects: ProjectItem[] = [],
    items: RentalItem[] = [];
  const releases: string[] = [];
  const changes: Record<string, string> = {};
  for (const { key, published, path, publishedAt: updatedAt } of sections.values()) {
    if (!published) continue;
    if (updatedAt) {
      changes[path] = updatedAt;
      releases.push(updatedAt);
    }
    if (key.startsWith("project:") || key.startsWith("rental:")) {
      if ((published.hidden && draft?.key !== key) || retired(String(published.slug))) continue;
      const item = { ...published, updatedAt };
      if (key.startsWith("project:")) projects.push(item as unknown as ProjectItem);
      else items.push(item as unknown as RentalItem);
    } else if (key.startsWith("page:")) Object.assign(result.pages, { [key.slice(5)]: published });
    else Object.assign(result, { [key]: published });
  }
  function order(a: { order?: number }, b: { order?: number }) {
    return (a.order ?? 100) - (b.order ?? 100);
  }
  return {
    ...result,
    preview: !!draft,
    changes,
    releases,
    work: { ...result.work, projects: projects.sort(order) },
    rentals: { ...result.rentals, items: items.sort(order) },
  };
});
export type Website = Awaited<ReturnType<typeof getSite>>;

export function pageMeta(path: string, title: string, description: string, image?: string): Metadata {
  const url = origin + path;
  const images = [{ url: new URL((image || "/og-default.jpg").split("#")[0], origin).href }];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      title,
      description,
      siteName: "Hot Beam Productions",
      locale: "en_US",
      url,
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export function publicPaths(site: Website) {
  return [
    "/",
    ...Object.keys(site.pages).map((slug) => "/" + slug),
    "/about",
    "/contact",
    "/work",
    "/rentals",
    ...site.work.projects.map((p) => "/work/" + p.slug),
    ...site.rentals.items.map((r) => "/rentals/" + r.slug),
    "/site-map",
    "/privacy-policy",
    "/terms-of-use",
  ];
}
