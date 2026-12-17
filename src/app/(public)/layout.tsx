import { getSite, serviceArea } from "@/lib/site";
import { Header } from "@/components/hb/navigation";
import { Footer, Structured } from "@/components/hb/structure";
import { Visit } from "@/components/hb/tracking";
import "./public.css";

export const dynamic = "force-dynamic";
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const site = await getSite();
  const { brand: b } = site;
  const org = b.url + "/#organization";
  return (
    <div className="hb-public">
      {site.releases.length > 0 && <meta name="hotbeam-release" content={site.releases.join(",")} />}
      <Structured
        value={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": org,
              url: b.url,
              name: b.name,
              alternateName: b.shortName,
              email: b.email,
              telephone: b.phoneHref,
              logo: new URL(b.heroLogo, b.url).href,
              ...(b.instagramUrl && { sameAs: [b.instagramUrl] }),
              description: b.valueProposition || site.home.description,
              contactPoint: {
                "@type": "ContactPoint",
                contactType: "Production and rental inquiries",
                url: b.url + "/contact",
                email: b.email,
                telephone: b.phoneHref,
              },
              location: { "@type": "Place", name: b.location },
              areaServed: serviceArea,
            },
            {
              "@type": "WebSite",
              "@id": b.url + "/#website",
              url: b.url,
              name: b.name,
              inLanguage: "en-US",
              publisher: { "@id": org },
            },
          ],
        }}
      />
      <Header navigation={site.navigation} logo={b.heroLogo} />
      {children}
      <Footer site={site} />
      {!site.preview && <Visit />}
    </div>
  );
}
