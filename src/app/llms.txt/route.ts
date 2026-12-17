import { getSite } from "@/lib/site";
export const dynamic = "force-dynamic";
export async function GET() {
  const site = await getSite();
  const url = site.brand.url;
  const link = (path: string, label: string, description: string) =>
    "- [" + label + "](" + url + path + ") — " + description;
  const content = [
    "# " + site.brand.name,
    "",
    "> " + site.home.description,
    "",
    site.footer.description,
    site.home.servicesText,
    link("/about", site.about.title, site.about.description),
    "",
    "## Production",
    "",
    ...Object.entries(site.pages).map(([key, value]) => link("/" + key, value.title, value.description)),
    "",
    "## Selected projects",
    "",
    ...site.work.projects
      .filter((p) => p.featured)
      .map((p) => link("/work/" + p.slug, p.title + " · " + p.location, p.description)),
    "",
    "## Equipment and inquiries",
    "",
    link("/rentals", site.rentals.heading.title, site.rentals.heading.subtitle),
    site.rentals.equipmentOnlyNote,
    link("/contact", site.contact.title, site.contact.description),
    "",
    site.brand.email + " · " + site.brand.phoneDisplay,
  ];
  return new Response(content.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
