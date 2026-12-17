import { getSite } from "@/lib/site";
import Link from "next/link";
import { Trail } from "./structure";

export async function Policy({ name, path }: { name: "privacy" | "terms"; path: string }) {
  const site = await getSite();
  const content = site[name];
  return (
    <main id="main" className="hb-document">
      <Trail site={site} path={path} label={content.title} />
      <h1>{content.title}</h1>
      {content.sections.map((section, i) => (
        <section key={i}>
          <h2>{section.title}</h2>
          <p>{section.description}</p>
        </section>
      ))}
      <h2>Contact</h2>
      <p>
        For questions about {name === "privacy" ? "this policy" : "these terms"}, contact {site.brand.name} at{" "}
        <a href={"mailto:" + site.brand.email}>{site.brand.email}</a>.
        {name === "terms" && (
          <> See our <Link href="/privacy-policy">Privacy Policy</Link> for how we handle personal information.</>
        )}
      </p>
    </main>
  );
}
