import data from "@/data/data.json";
import { about, contact, footer, home, navigation, pages } from "@/data/pages";
import privacy from "@/data/privacy.json";
import terms from "@/data/terms.json";
import { projectTemplate, rentalTemplate, type ContentSection } from "./content-types";
import { productionPaths } from "./production-links";

export const origin = (process.env.HB_PUBLIC_ORIGIN || "https://www.hotbeamproductions.com").replace(
  /\/$/,
  "",
);
const brand = {
  ...data.brand,
  url: origin,
  location: "Boulder, Colorado",
  region: "Colorado and nationwide",
  heroLogo: "/reel/logo.webp",
  valueProposition: "",
};
const work = {
  roleHeading: "Production credits",
  cta: "Request a proposal",
  inquiryHeading: "Work with Hot Beam",
  inquiryLabel: "Request a proposal",
  heading: {
    title: "Selected productions",
    label: "Our work",
  },
  seoTitle: "Concerts, Corporate Events & Festivals",
  seoDescription:
    "Explore Hot Beam’s work with FISHER at Bloomington Speedway, Louis the Child in Vail and OMNOM at Indiana University, plus a laser projection in Crested Butte."
};
const rentals = {
  inquiryHeading: "Production packages & individual rentals",
  inquiryLabel: "Request a rental quote",
  inventoryHeading: "Equipment by department",
  stockHeading: "Rental inquiries",
  equipmentOnlyHeading: "Equipment-only laser rentals",
  equipmentOnlyNote:
    "Qualified clients can rent lasers without an operator. We verify qualifications by email after your inquiry.",
  responseNote: "Inquiries do not reserve equipment.",
  featuredEquipment: "unity-elite-pro-40-fb4",
  featuredLabel: "Featured rental",
  featuredLink: "Rental details",
  heading: {
    title: "AV Equipment Rentals",
    subtitle:
      "Rent lighting, lasers, LED video, DJ backline, staging and rigging in Colorado. Our rental team can quote individual items or put together a package from your production specifications.",
    label: "Rentals",
  },
  categories: [
    ...data.rentals.categories,
    { value: "audio-dj", label: "DJ & backline" },
    { value: "atmospherics", label: "Atmospherics" },
    { value: "rigging", label: "Rigging" },
    { value: "staging", label: "Staging" },
    { value: "power", label: "Power" },
  ],
  footerNote:
    "For a package quote, email your technical rider, stage plot or equipment list to our rental team.",
  seoTitle: "AV Equipment Rentals in Colorado",
  seoDescription:
    "AV equipment rentals in Denver, Boulder and across Colorado. Browse LED walls, lasers, lighting, DJ backline, staging and rigging. Request a quote.",
};
export const initial = { brand, navigation, footer, home, work, rentals, contact, about, privacy, terms };
type Data = Record<string, unknown>;
function section(
  key: string,
  label: string,
  path: string,
  published: Data | null,
  group = "Website",
): ContentSection {
  return { key, label, path, published, group, revision: 0, draft: null };
}
export function itemSection(key: string, value: Data | null) {
  const [kind, slug] = key.split(":");
  const project = kind === "project";
  return section(
    key,
    String(value?.[project ? "title" : "name"] || slug),
    (project ? "/work/" : "/rentals/") + slug,
    value,
    project ? "Projects" : "Equipment",
  );
}

export const retired = (slug: string) =>
  slug === "lightspace-unicorn-40w-fb4" ||
  slug === "1-5m-f34-aluminum-square-truss" ||
  slug === "premium-led-video-wall-system-2-8mm-vx400" ||
  /(^|-)bunt(-|$)/i.test(slug);
export const seed: ContentSection[] = [
  section("home", "Homepage", "/", home),
  section("work", "Our work", "/work", work),
  section("rentals", "Equipment rentals", "/rentals", rentals),
  section("about", "About us", "/about", about),
  section("contact", "Contact us", "/contact", contact),
  ...productionPaths.map((slug) =>
    section("page:" + slug, pages[slug].title, "/" + slug, pages[slug], "Production"),
  ),
  section("navigation", "Navigation", "/", navigation, "Settings"),
  section("brand", "Company details", "/", brand, "Settings"),
  section("footer", "Footer", "/", footer, "Settings"),
  section("privacy", "Privacy policy", "/privacy-policy", privacy, "Settings"),
  section("terms", "Terms of use", "/terms-of-use", terms, "Settings"),
  ...data.work.projects
    .filter((p) => !retired(p.slug))
    .map((p, i) => itemSection("project:" + p.slug, { ...projectTemplate, order: i, ...p })),
  ...data.rentals.items
    .filter((p) => !retired(p.slug))
    .map((p) => itemSection("rental:" + p.slug, { ...rentalTemplate, ...p })),
];
