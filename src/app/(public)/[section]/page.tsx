import Link from "next/link";
import { notFound } from "next/navigation";
import { getSite, pageMeta, serviceArea } from "@/lib/site";
import { marketFor, productionContact, type ProductionPath } from "@/lib/production-links";
import { Markets } from "@/components/hb/navigation";
import { Backdrop, More, ServiceLinks, Structured } from "@/components/hb/structure";
import { BreadcrumbJsonLd } from "@/components/breadcrumb-jsonld";
import type { ServiceCategory } from "@/lib/types";

type Props = { params: Promise<{ section: string }> };
const rentalCategories: Partial<Record<ProductionPath, ServiceCategory>> = {
  production: "staging",
  "conference-av": "video",
  "college-concerts": "audio-dj",
  lasers: "lasers",
  lighting: "lighting",
  video: "video",
};

async function getPage(props: Props) {
  const site = await getSite();
  const { section } = await props.params;
  if (!Object.hasOwn(site.pages, section)) notFound();
  const key = section as ProductionPath;
  return { site, section: key, page: site.pages[key] };
}
export async function generateMetadata(props: Props) {
  const { section, page: p } = await getPage(props);
  return pageMeta("/" + section, p.seoTitle || p.title, p.seoDescription || p.description, p.imageUrl);
}
export default async function Page(props: Props) {
  const { site, section, page: p } = await getPage(props);
  const market = marketFor(section);
  const parent = market && market !== section ? market : undefined;
  const splitHero = p.imageUrl && (section === "corporate-events" || section === "festivals");
  const url = site.brand.url + "/" + section;
  const credits = p.credits.flatMap((c) =>
    site.work.projects.filter((proj) => proj.slug === c.project).map((project) => ({ ...c, entry: project })),
  );
  const equipment = site.rentals.items.filter(({ category }) => category === rentalCategories[section]);
  return (
    <main id="main" data-dept={section}>
      <BreadcrumbJsonLd
        baseUrl={site.brand.url}
        items={[
          { name: "Home", href: "/" },
          ...(parent ? [{ name: site.pages[parent].title, href: "/" + parent }] : []),
          { name: p.title, href: "/" + section },
        ]}
      />
      <Structured
        value={{
          "@context": "https://schema.org",
          "@type": "Service",
          "@id": url + "#service",
          name: p.title,
          serviceType: p.title,
          description: p.description,
          url,
          areaServed: serviceArea,
          ...(p.imageUrl && { image: new URL(p.imageUrl, site.brand.url).href }),
          ...(credits.length > 0 && {
            subjectOf: credits.map(({ entry }) => ({
              "@type": "CreativeWork",
              "@id": site.brand.url + "/work/" + entry.slug + "#project",
              url: site.brand.url + "/work/" + entry.slug,
              name: entry.title,
            })),
          }),
          provider: { "@id": site.brand.url + "/#organization" },
        }}
      />
      <Markets navigation={site.navigation} />
      <section className={splitHero ? "hb-event-hero" : "hb-banner"}>
        {p.imageUrl && <Backdrop src={p.imageUrl} eager />}
        <div>
          <h1>{p.title}</h1>
          <p>{p.description}</p>
          <Link className="hb-button" href={productionContact(section)}>
            {p.cta}
          </Link>
        </div>
      </section>
      <div className="hb-details">
        <article>
          <h2>{p.heading}</h2>
          {p.sections.map((s, i) => (
            <section key={i}>
              <h3>{s.title}</h3>
              <p>{s.description}</p>
            </section>
          ))}
          {section === "conference-av" && (
            <p>
              <a className="hb-proposal-email" href={"mailto:" + site.brand.email}>
                {site.brand.email}
              </a>
            </p>
          )}
          <More href={productionContact(section)}>{p.cta}</More>
          <ServiceLinks site={site} except={section} />
        </article>
        {(credits.length > 0 || equipment.length > 0) && (
          <aside className="hb-credits">
            {credits.length > 0 && <h2>{p.creditHeading}</h2>}
            {credits.map(({ title, linkLabel, entry, href }, i) => (
              <article key={i}>
                <h3>
                  <Link href={"/work/" + entry.slug}>{title || entry.title}</Link>
                </h3>
                <p>{entry.description}</p>
                <More href={href}>{linkLabel}</More>
              </article>
            ))}
            {equipment.length > 0 && (
              <nav className="hb-equipment-links" aria-label={site.rentals.heading.title}>
                <h2>{site.rentals.heading.title}</h2>
                {equipment.map((item) => (
                  <More key={item.id} href={"/rentals/" + item.slug}>
                    {item.name}
                  </More>
                ))}
              </nav>
            )}
          </aside>
        )}
      </div>
    </main>
  );
}
