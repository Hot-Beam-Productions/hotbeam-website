import Link from "next/link";
import { notFound } from "next/navigation";
import { getSite, pageMeta, serviceArea } from "@/lib/site";
import { marketFor, productionContact, type ProductionPath } from "@/lib/production-links";
import { Markets } from "@/components/hb/navigation";
import { Backdrop, More, ServiceLinks, Structured } from "@/components/hb/structure";
import { BreadcrumbJsonLd } from "@/components/breadcrumb-jsonld";
import { CatalogMedia } from "@/components/catalog/catalog-media";
import { referenceOnly } from "@/components/catalog/entries";

type Props = { params: Promise<{ section: string }> };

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
  const equipment = p.featuredRentals.flatMap((slug) =>
    site.rentals.items.filter((item) => item.slug === slug),
  );
  const services = <ServiceLinks site={site} section={section} />;
  const shortCredits = credits.length > 0 && credits.length <= 2;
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
              description: entry.description,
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
          {!shortCredits && services}
        </article>
        {credits.length > 0 && (
          <aside className="hb-credits">
            <h2>{p.creditHeading}</h2>
            {credits.map(({ title, linkLabel, entry, href }, i) => {
              const projectPath = "/work/" + entry.slug;
              const secondary = href && href !== projectPath;
              // Older pages repeated "View project" under the linked title.
              const note = !secondary && linkLabel !== "View project" && !entry.description.includes(linkLabel);
              return (
                <article key={i}>
                  <h3>
                    <More href={projectPath}>{title || entry.title}</More>
                  </h3>
                  {note && <span className="hb-credit-note">{linkLabel}</span>}
                  <p>{entry.description}</p>
                  {secondary && linkLabel && <More href={href}>{linkLabel}</More>}
                </article>
              );
            })}
            {shortCredits && services}
          </aside>
        )}
      </div>
      {equipment.length > 0 && (
        <nav className="hb-equipment-links" aria-labelledby="featured-rentals">
          <h2 id="featured-rentals">{site.rentals.heading.title}</h2>
          <div>
            {equipment.map((item) => (
              <More key={item.id} href={"/rentals/" + item.slug}>
                <CatalogMedia kind="thumb" src={item.imageUrl} alt="" />
                <span>
                  {item.name}
                  {referenceOnly(item) && <small>Reference photo only</small>}
                </span>
              </More>
            ))}
          </div>
        </nav>
      )}
    </main>
  );
}
