import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { BreadcrumbJsonLd } from "@/components/breadcrumb-jsonld";
import { CatalogHeader } from "@/components/catalog/catalog-header";
import { Structured } from "@/components/hb/structure";
import { CatalogMedia, ShowHighlights } from "@/components/catalog/catalog-media";
import {
  eventFor,
  highlightPosters,
  productionInquiry,
  projectImageAlt,
  projectMedia,
  services,
} from "@/components/catalog/entries";
import { isSupportedVideoUrl, stripMediaUrlDecorators } from "@/lib/media-url";
import { specialties as specialtyPages } from "@/lib/production-links";
import { getSite, pageMeta } from "@/lib/site";
import styles from "@/components/catalog/catalog.module.css";

interface Props {
  params: Promise<{ slug: string }>;
}

async function getProject({ params }: Props) {
  const { slug } = await params;
  const { work, brand, pages } = await getSite();
  const project = work.projects.find((p) => p.slug === slug);
  if (!project) notFound();
  const media = projectMedia(project);
  const image = media.find((src) => !isSupportedVideoUrl(src));
  return {
    project,
    brand,
    work,
    pages,
    media,
    image: image && stripMediaUrlDecorators(image),
    path: `/work/${slug}`,
  };
}

export async function generateMetadata(props: Props) {
  const { path, project, image } = await getProject(props);
  return pageMeta(
    path,
    project.seoTitle || project.title,
    project.seoDescription || project.description,
    image || "/og-default.jpg",
  );
}

export default async function ProjectPage(props: Props) {
  const { project, brand, work, pages, path, media, image } = await getProject(props);
  const event = eventFor(project);
  const film = media.find((src) => highlightPosters.has(src));
  const poster = film && highlightPosters.get(film);
  const gallery = media.filter((src) => src !== film);
  const story = project.longDescription?.trim();
  // Hot Beam's role at Bloomington Speedway was limited to stage management.
  const credit = project.id === "fisher-bloomington-speedway" ? "contributor" : "creator";
  const publicClient = project.client && project.client !== "Private corporate client" ? project.client : "";
  const specialties = project.services.filter((service) => ["lasers", "lighting", "video"].includes(service));
  // A page can feature the project without describing the entire scope of the show.
  const relatedPages = specialtyPages.filter((slug) =>
    pages[slug].credits.some((credit) => credit.project === project.slug),
  );

  return (
    <main id="main" className={styles.catalog}>
      <BreadcrumbJsonLd
        baseUrl={brand.url}
        items={[
          { name: "Home", href: "/" },
          { name: work.heading.title, href: "/work" },
          { name: project.title, href: path },
        ]}
      />
      <Structured
        value={{
          "@context": "https://schema.org",
          "@type": "CreativeWork",
          "@id": brand.url + path + "#project",
          name: project.title,
          url: brand.url + path,
          description: project.description,
          contentLocation: { "@type": "Place", name: project.location },
          [credit]: { "@id": brand.url + "/#organization" },
          about: [event?.path || "production", ...specialties].map((slug) => ({
            "@type": "Service",
            "@id": brand.url + "/" + slug + "#service",
            url: brand.url + "/" + slug,
          })),
          ...(image ? { image: new URL(image, brand.url).href } : {}),
        }}
      />
      <CatalogHeader title={project.title} back={{ href: "/work", label: work.heading.label }} />
      <div className={`${styles.wrap} ${styles.split}`}>
        {film && poster && (
          <ShowHighlights key={film} src={film} poster={poster} alt={projectImageAlt(project, film)} />
        )}
        <article className={styles.copy}>
          <h2>{project.location}</h2>
          <p>{project.description}</p>
          {story && story !== project.description && <p>{story}</p>}
          <Link className="hb-button" href={productionInquiry(project)}>
            {work.cta}
          </Link>
        </article>
        {gallery.length > 0 && (
          <figure className={styles.gallery}>
            {gallery.map((src, i) => (
              <CatalogMedia
                key={src}
                src={src}
                kind="show"
                priority={!film && i === 0}
                alt={projectImageAlt(project, src, i)}
              />
            ))}
            {(project.photoCredit || project.instagramPostUrl) && (
              <figcaption>
                {project.photoCredit && <span>Photography by {project.photoCredit}</span>}
                {project.instagramPostUrl && (
                  <a href={project.instagramPostUrl} target="_blank" rel="noopener noreferrer">
                    View the show on Instagram <span aria-hidden="true">↗</span>
                  </a>
                )}
              </figcaption>
            )}
          </figure>
        )}
        <aside className={styles.aside}>
          <span className={styles.label}>{event?.credit || "Event production"}</span>
          <h2>{work.roleHeading}</h2>
          {(project.role || project.services.length > 0) && (
            <p>{project.role || project.services.map((service) => services[service]).join(" · ")}</p>
          )}
          {(project.performer || publicClient || project.partner) && (
            <dl className={styles.credits}>
              {project.performer && (
                <div>
                  <dt>Artist</dt>
                  <dd>{project.performer}</dd>
                </div>
              )}
              {publicClient && (
                <div>
                  <dt>Client</dt>
                  <dd>{publicClient}</dd>
                </div>
              )}
              {project.partner && (
                <div>
                  <dt>Partner</dt>
                  <dd>{project.partner}</dd>
                </div>
              )}
            </dl>
          )}
          <nav aria-label="Related services" className={styles.related}>
            <Link href={event ? `/${event.path}` : "/production"}>
              {event?.label || "Production services"}
              <ChevronRight aria-hidden="true" />
            </Link>
            {relatedPages.map((slug) => (
              <Link key={slug} href={`/${slug}`}>
                {pages[slug].title}
                <ChevronRight aria-hidden="true" />
              </Link>
            ))}
            {specialties.length === 3 && event ? (
              <Link href="/production">
                Production services
                <ChevronRight aria-hidden="true" />
              </Link>
            ) : (
              specialties.map((key) => (
                <Link key={key} href={`/${key}`}>
                  {services[key]}
                  <ChevronRight aria-hidden="true" />
                </Link>
              ))
            )}
          </nav>
        </aside>
      </div>
    </main>
  );
}
