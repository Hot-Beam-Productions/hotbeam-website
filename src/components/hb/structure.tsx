import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Website } from "@/lib/site";
import { BreadcrumbJsonLd } from "@/components/breadcrumb-jsonld";
import { departments, marketFor, specialties, type ProductionPath } from "@/lib/production-links";

export function Structured({ value }: { value: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(value).replace(/</g, "\\u003c") }}
    />
  );
}

export function Trail({ label, path, site }: { label: string; path: string; site: Website }) {
  return (
    <BreadcrumbJsonLd
      baseUrl={site.brand.url}
      items={[
        { name: "Home", href: "/" },
        { name: label, href: path },
      ]}
    />
  );
}

export function More({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link className="hb-more" href={href}>
      {children}
      <ChevronRight aria-hidden="true" />
    </Link>
  );
}

export function Backdrop({ src, eager = false }: { src: string; eager?: boolean }) {
  // Only the bundled banners have a second export. Editor uploads use their original URL.
  const bundled = /^\/shows\/banners\/[a-z-]+\.webp(?:\?v=\d+)?$/.test(src);
  return (
    <picture className="hb-backdrop">
      {bundled && <source media="(max-width: 700px)" srcSet={src.replace(".webp", "-small.webp")} />}
      <Image
        src={src}
        alt=""
        unoptimized
        fill
        // Keep the image behind the copy even before the page stylesheet loads.
        style={{ objectFit: "cover", zIndex: -2, pointerEvents: "none" }}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "low"}
      />
    </picture>
  );
}

export function ServiceLinks({ site, except }: { site: Website; except?: ProductionPath }) {
  const links: ProductionPath[] = departments.filter((key) => key !== except);
  if (except) {
    const child = specialties.find((key) => marketFor(key) === except);
    if (child) links.unshift(child);
    const parent = marketFor(except);
    if (parent && parent !== except) links.unshift(parent);
    if (except === "production" || except === "lighting" || except === "video") links.push("conference-av");
  }
  return (
    <nav className="hb-service-links" aria-label="Related services">
      {links.map((slug) => (
        <More href={"/" + slug} key={slug}>
          {site.pages[slug].title}
        </More>
      ))}
      {except && <More href="/rentals">{site.rentals.heading.title}</More>}
    </nav>
  );
}

export function Footer({ site }: { site: Website }) {
  const { brand, footer, navigation: n } = site;
  return (
    <footer className="hb-footer">
      <div className="hb-footer-main">
        <div>
          <h2>
            <Link href="/contact">{footer.headline}</Link>
          </h2>
          <p>{footer.description}</p>
          <address>
            <a href={"tel:" + brand.phoneHref}>{brand.phoneDisplay}</a>
            <a href={"mailto:" + brand.email}>{brand.email}</a>
          </address>
        </div>
        <nav aria-label="Production">
          <Link href="/concerts-touring">{n.concerts}</Link>
          <Link href="/corporate-events">{n.corporate}</Link>
          <Link href="/festivals">{n.festivals}</Link>
          <Link href="/production">{site.pages.production.title}</Link>
        </nav>
        <nav aria-label="Company">
          <Link href="/work">{footer.workLabel}</Link>
          <Link href="/rentals">{footer.rentalLabel}</Link>
          <Link href="/about">{site.about.title}</Link>
          <Link href="/contact">{footer.contactLabel}</Link>
        </nav>
      </div>
      <div className="hb-legal">
        <span>© {brand.name}</span>
        <a href={brand.instagramUrl}>Instagram</a>
        <Link href="/site-map">Site map</Link>
        <Link href="/privacy-policy">Privacy</Link>
        <Link href="/terms-of-use">Terms</Link>
      </div>
    </footer>
  );
}
