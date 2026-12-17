import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { BreadcrumbJsonLd } from "@/components/breadcrumb-jsonld";
import { referenceOnly } from "@/components/catalog/entries";
import { CatalogHeader } from "@/components/catalog/catalog-header";
import { CatalogMedia } from "@/components/catalog/catalog-media";
import { Inventory } from "@/components/catalog/inventory";
import { getSite, pageMeta } from "@/lib/site";
import styles from "@/components/catalog/catalog.module.css";

export async function generateMetadata() {
  const { rentals } = await getSite();
  return pageMeta(
    "/rentals",
    rentals.seoTitle || rentals.heading.title,
    rentals.seoDescription || rentals.heading.subtitle,
  );
}

export default async function RentalsPage() {
  const { brand, rentals } = await getSite();
  const featured = rentals.items.find((item) => item.id === rentals.featuredEquipment);

  return (
    <main id="main" className={styles.catalog}>
      <BreadcrumbJsonLd
        baseUrl={brand.url}
        items={[
          { name: "Home", href: "/" },
          { name: rentals.heading.title, href: "/rentals" },
        ]}
      />
      <CatalogHeader title={rentals.heading.title} />
      <div className={styles.intro}>
        <div className={`${styles.wrap} ${styles.split}`}>
          <div className={styles.copy}>
            <h2>{rentals.inquiryHeading}</h2>
            <p>{rentals.heading.subtitle}</p>
            <Link href="/contact?type=rental" className="hb-button">
              {rentals.inquiryLabel}
            </Link>
          </div>
          {featured && (
            <aside className={styles.aside}>
              <Link className={styles.spotlight} href={`/rentals/${featured.slug}`}>
                <CatalogMedia kind="thumb" src={featured.imageUrl} alt="" priority />
                <div>
                  <span className={styles.label}>{rentals.featuredLabel}</span>
                  <h2>{featured.name}</h2>
                  {referenceOnly(featured) && (
                    <small className={styles.exampleNote}>Reference photo only</small>
                  )}

                  <span className={styles.direct}>
                    {rentals.featuredLink} <ChevronRight aria-hidden="true" />
                  </span>
                </div>
              </Link>
            </aside>
          )}
        </div>
      </div>
      <Inventory heading={rentals.inventoryHeading} items={rentals.items} categories={rentals.categories} />
      <div className={styles.end}>
        <div className={styles.wrap}>
          <p>{rentals.footerNote}</p>
          <Link href="/contact?type=rental" className="hb-button">
            {rentals.inquiryLabel}
          </Link>
        </div>
      </div>
    </main>
  );
}
