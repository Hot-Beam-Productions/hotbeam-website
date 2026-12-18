import Link from "next/link";
import Image from "next/image";
import { getSite, pageMeta } from "@/lib/site";
import { projectImageAlt } from "@/components/catalog/entries";
import { Reel, Markets } from "@/components/hb/navigation";
import { Backdrop, More, ServiceLinks } from "@/components/hb/structure";
import { isSupportedVideoUrl } from "@/lib/media-url";

export async function generateMetadata() {
  const { home } = await getSite();
  return pageMeta("/", home.seoTitle, home.seoDescription, home.reel.imageUrl);
}

export default async function Home() {
  const site = await getSite();
  const { home: h, work } = site;
  const stories = h.featuredProjects.flatMap((slug) => work.projects.filter((p) => p.slug === slug));
  const photos = stories.filter((p) => p.mainImageUrl && !isSupportedVideoUrl(p.mainImageUrl));
  const spread = stories.length === 2 && photos.length === 1;
  return (
    <main id="main">
      <Reel key={h.reel.videoUrl + "|" + h.reel.mobileVideoUrl} reel={h.reel} />
      <Markets navigation={site.navigation} />
      <section className="hb-intro">
        <h1>{h.title}</h1>
        <p>{h.description}</p>
        <Link href="/contact?type=production" className="hb-button">
          {h.cta}
        </Link>
      </section>
      {stories.length > 0 && (
        <section
          className={spread ? "hb-stories hb-spread" : "hb-stories"}
          aria-label="Featured productions"
        >
          {stories.map((p) => (
            <div className="hb-story-item" key={p.id}>
              {photos.includes(p) && (
                <Image
                  className="hb-shot"
                  style={{ objectFit: "cover" }}
                  unoptimized
                  width={920}
                  height={540}
                  src={p.mainImageUrl}
                  alt={projectImageAlt(p, p.mainImageUrl)}
                />
              )}
              <article>
                <small>
                  {p.eventType === "corporate-events"
                    ? "Corporate event"
                    : p.eventType === "festivals"
                      ? "Festival"
                      : p.eventType === "concerts-touring"
                        ? "Concert"
                        : "Production"}{" "}
                  &nbsp; / &nbsp; {p.location}
                </small>
                <h2>
                  <More href={"/work/" + p.slug}>{p.title}</More>
                </h2>
                <p>{p.description}</p>
              </article>
            </div>
          ))}
        </section>
      )}
      <section className="hb-services" id="capabilities">
        <div>
          <h2>{h.servicesHeading}</h2>
          <p>{h.servicesText}</p>
        </div>
        <ServiceLinks site={site} />
      </section>
      <section className="hb-rent" id="equipment-rentals">
        <Backdrop src="/shows/banners/backline.webp" />
        <h2>{h.rentalHeading}</h2>
        <p>{h.rentalDescription}</p>
        <Link href="/rentals" className="hb-button">
          {h.rentalLink}
        </Link>
      </section>
    </main>
  );
}
