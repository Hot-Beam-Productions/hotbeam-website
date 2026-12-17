import Link from "next/link";
import { getSite, pageMeta } from "@/lib/site";
import { productionPaths } from "@/lib/production-links";
export function generateMetadata() {
  return pageMeta(
    "/site-map",
    "Site Map",
    "Explore Hot Beam’s production services, concert and corporate projects, rental inventory and contact information.",
  );
}
export default async function SiteMap() {
  const site = await getSite();
  const groups = [
    {
      title: "Hot Beam Productions",
      links: [
        ["/", "Home"],
        ["/about", site.about.title],
        ["/contact", site.contact.title],
        ["/privacy-policy", site.privacy.title],
        ["/terms-of-use", site.terms.title],
      ],
    },
    {
      title: "Production",
      links: productionPaths.map((slug) => ["/" + slug, site.pages[slug].title]),
    },
    {
      title: "Our work",
      links: [
        ["/work", site.work.heading.title],
        ...site.work.projects.map((p) => ["/work/" + p.slug, p.title]),
      ],
    },
    {
      title: "Equipment",
      links: [
        ["/rentals", site.rentals.heading.title],
        ...site.rentals.items.map((p) => ["/rentals/" + p.slug, p.name]),
      ],
    },
  ];
  return (
    <main id="main" className="hb-document">
      <h1>Site map</h1>
      {groups.map((g) => (
        <section key={g.title}>
          <h2>{g.title}</h2>
          <ul>
            {g.links.map(([path, label]) => (
              <li key={path}>
                <Link href={path}>{label}</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
