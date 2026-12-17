// The two specialty pages use an existing event type in navigation and in inquiries.
export const markets = ["concerts-touring", "corporate-events", "festivals"] as const;
export const departments = ["production", "lasers", "lighting", "video"] as const;
export const specialties = ["college-concerts", "conference-av"] as const;
export const productionPaths = [...markets, ...departments, ...specialties] as const;
export type ProductionPath = (typeof productionPaths)[number];

export function marketFor(slug: string) {
  if (slug === "conference-av") return "corporate-events";
  if (slug === "college-concerts") return "concerts-touring";
  return markets.find((key) => key === slug);
}

export function productionContact(slug: string) {
  const event = marketFor(slug);
  if (event) return "/contact?type=production&event=" + event;
  if (slug === "production") return "/contact?type=production";
  if (departments.some((key) => key === slug)) return "/contact?type=production&service=" + slug;
  return "/contact";
}
