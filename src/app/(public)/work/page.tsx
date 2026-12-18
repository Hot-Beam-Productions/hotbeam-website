import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { BreadcrumbJsonLd } from "@/components/breadcrumb-jsonld";
import { CatalogHeader } from "@/components/catalog/catalog-header";
import { CatalogMedia } from "@/components/catalog/catalog-media";
import { eventFor, projectMedia, usableMedia } from "@/components/catalog/entries";
import { isSupportedVideoUrl } from "@/lib/media-url";
import { getSite, pageMeta } from "@/lib/site";
import styles from "@/components/catalog/catalog.module.css";

export async function generateMetadata() {
  const { work } = await getSite();
  return pageMeta("/work", work.seoTitle || work.heading.title, work.seoDescription);
}

export default async function WorkPage() {
  const { work, brand } = await getSite();
  const featured = work.projects.filter((project) => project.featured);

  return (
    <main id="main" className={styles.catalog}>
      <BreadcrumbJsonLd
        baseUrl={brand.url}
        items={[
          { name: "Home", href: "/" },
          { name: work.heading.title, href: "/work" },
        ]}
      />
      <CatalogHeader title={work.heading.title} />
      {featured.length > 0 && (
        <section aria-label="Project stories">
          <div className={styles.wrap}>
            {featured.map((project) => {
              const thumbnail = project.listingImageUrl;
              const image =
                thumbnail && usableMedia(thumbnail) && !isSupportedVideoUrl(thumbnail)
                  ? thumbnail
                  : projectMedia(project).find((src) => !isSupportedVideoUrl(src));
              const event = eventFor(project);
              return (
                <Link href={`/work/${project.slug}`} key={project.id} className={styles.story}>
                  {image && <CatalogMedia src={image} kind="featured" alt="" />}
                  <div className={styles.storyName}>
                    <span className={styles.label}>
                      {event && event.credit + "  /  "}
                      {project.location}
                    </span>
                    <h2>{project.title}</h2>
                  </div>
                  <p>{project.description}</p>
                  <ChevronRight aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        </section>
      )}
      <div className={styles.end}>
        <div className={styles.wrap}>
          <h2>{work.inquiryHeading}</h2>
          <Link href="/contact?type=production" className="hb-button">
            {work.inquiryLabel}
          </Link>
        </div>
      </div>
    </main>
  );
}
