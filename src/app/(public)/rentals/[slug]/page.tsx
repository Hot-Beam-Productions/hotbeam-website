import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { BreadcrumbJsonLd } from "@/components/breadcrumb-jsonld";
import { CatalogHeader } from "@/components/catalog/catalog-header";
import { Structured } from "@/components/hb/structure";
import { CatalogMedia } from "@/components/catalog/catalog-media";
import { referenceOnly, rentalInquiry, services, usableMedia } from "@/components/catalog/entries";
import { isSupportedVideoUrl, stripMediaUrlDecorators } from "@/lib/media-url";
import { getSite, pageMeta } from "@/lib/site";
import styles from "@/components/catalog/catalog.module.css";

interface Props {
  params: Promise<{ slug: string }>;
}

async function getItem({ params }: Props) {
  const { slug } = await params;
  const { rentals, brand, contact, pages } = await getSite();
  const item = rentals.items.find((entry) => entry.slug === slug);
  if (!item) notFound();
  const image =
    !referenceOnly(item) && usableMedia(item.imageUrl) && !isSupportedVideoUrl(item.imageUrl)
      ? stripMediaUrlDecorators(item.imageUrl)
      : undefined;
  const service =
    item.category === "video" || item.category === "lighting" || item.category === "lasers"
      ? item.category
      : "production";
  return {
    rentals,
    item,
    brand,
    contact,
    service,
    serviceName: pages[service].title,
    image,
    path: `/rentals/${item.slug}`,
  };
}

export async function generateMetadata(props: Props) {
  const { path, item, image } = await getItem(props);
  return pageMeta(
    path,
    item.seoTitle || `${item.name} Rental`,
    item.seoDescription || item.description,
    image || "/og-default.jpg",
  );
}

export default async function RentalDetailPage(props: Props) {
  const { brand, rentals, item, path, image, contact, service, serviceName } = await getItem(props);
  const related = rentals.items.filter(
    (entry) => entry.id !== item.id && item.frequentlyRentedTogether?.includes(entry.id),
  );
  const department =
    rentals.categories.find(({ value }) => value === item.category)?.label || services[item.category];
  return (
    <main id="main" className={styles.catalog}>
      <BreadcrumbJsonLd
        baseUrl={brand.url}
        items={[
          { name: "Home", href: "/" },
          { name: rentals.heading.title, href: "/rentals" },
          { name: item.name, href: path },
        ]}
      />
      <Structured
        value={{
          "@context": "https://schema.org",
          "@type": "Service",
          "@id": brand.url + path + "#rental",
          name: `${item.name} Rental`,
          serviceType: "Event equipment rental",
          category: department,
          description: item.description,
          url: brand.url + path,
          provider: { "@id": brand.url + "/#organization" },
          ...(image ? { image: new URL(image, brand.url).href } : {}),
        }}
      />
      <CatalogHeader title={item.name} back={{ href: "/rentals#inventory", label: rentals.heading.title }} />
      <div className={`${styles.wrap} ${styles.split}`}>
        <article className={styles.productCopy}>
          <span className={styles.label}>{department}</span>
          <p>{item.description}</p>
          {referenceOnly(item) ? (
            <figure className={styles.example}>
              <CatalogMedia kind="product" src={item.imageUrl} alt={"Example of a " + item.name} priority />
              <figcaption>
                Reference photo only.{" "}
                {item.category === "lasers"
                  ? "The rental unit is a different model."
                  : "Hardware may vary. Contact us for the exact model."}
              </figcaption>
            </figure>
          ) : (
            <CatalogMedia kind="product" src={item.imageUrl} alt={item.name} priority />
          )}
          {item.specs.length > 0 && (
            <section className={styles.specs}>
              <h2>Specifications</h2>
              <ul>
                {item.specs.map((spec, i) => {
                  const split = spec.indexOf(":");
                  return (
                    <li key={i}>
                      {split > 0 ? (
                        <>
                          <strong>{spec.slice(0, split)}</strong>
                          <span>{spec.slice(split + 1).trim()}</span>
                        </>
                      ) : (
                        spec
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </article>
        <aside className={styles.aside}>
          <h2>{rentals.stockHeading}</h2>
          <p>{contact.rentalHelp}</p>
          <Link href={rentalInquiry(item)} className="hb-button">
            {rentals.inquiryLabel}
          </Link>
          <p className={styles.note}>{rentals.responseNote}</p>
          {item.category === "lasers" && (
            <>
              <h2>{rentals.equipmentOnlyHeading}</h2>
              <p>{rentals.equipmentOnlyNote}</p>
            </>
          )}
          <Link href={"/" + service} className={styles.direct}>
            {serviceName} <ChevronRight aria-hidden="true" />
          </Link>
          {related.length > 0 && (
            <nav className={styles.related} aria-label="Related equipment">
              <h2>Related equipment</h2>
              {related.map((entry) => (
                <Link key={entry.id} href={`/rentals/${entry.slug}`}>
                  {entry.name}
                  <ChevronRight aria-hidden="true" />
                </Link>
              ))}
            </nav>
          )}
        </aside>
      </div>
    </main>
  );
}
