import { getSite, pageMeta } from "@/lib/site";
import { isLocal } from "@/lib/hb-server";
import { Structured, Trail } from "@/components/hb/structure";
import { inquiryRental } from "@/components/catalog/entries";
import { InquiryForm } from "@/components/hb/inquiry-form";
import "./contact.css";

export async function generateMetadata() {
  const { contact } = await getSite();
  return pageMeta("/contact", contact.seoTitle, contact.seoDescription);
}
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
export default async function Contact({ searchParams }: Props) {
  const [site, query] = await Promise.all([getSite(), searchParams]);
  const { brand, contact: c } = site;
  const rental = inquiryRental(site.rentals.items, query.item);
  const project = site.work.projects.find((p) => p.slug === query.project);
  const type =
    query.type === "general"
      ? "general"
      : query.type === "rental" || (typeof query.item === "string" && query.item)
        ? "rental"
        : "production";
  const event = typeof query.event === "string" ? query.event : project?.eventType || "";
  const service = typeof query.service === "string" ? query.service : "";
  return (
    <main id="main" className="hb-inquire">
      <Trail label={c.title} path="/contact" site={site} />
      <Structured
        value={{
          "@context": "https://schema.org",
          "@type": "ContactPage",
          url: brand.url + "/contact",
          name: c.title,
          description: c.description,
          mainEntity: { "@id": brand.url + "/#organization" },
        }}
      />
      <section>
        <h1>{c.title}</h1>
        <p>{c.description}</p>
        <InquiryForm
          key={[type, event, service, rental?.id].join(":")}
          content={c}
          initial={type}
          local={isLocal()}
          preview={site.preview}
          event={event}
          service={service}
          email={brand.email}
          model={rental?.name || ""}
          laser={rental?.category === "lasers"}
        />
      </section>
      <aside className="hb-direct">
        <h2>{c.directHeading}</h2>
        <a href={"tel:" + brand.phoneHref}>{brand.phoneDisplay}</a>
        <a href={"mailto:" + brand.email}>{brand.email}</a>
        <h3>{brand.location}</h3>
        <p>{c.locationText}</p>
      </aside>
    </main>
  );
}
