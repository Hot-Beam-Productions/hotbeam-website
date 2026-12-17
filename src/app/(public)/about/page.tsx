import Link from "next/link";
import { getSite, pageMeta, type Website } from "@/lib/site";
import { Structured, Trail } from "@/components/hb/structure";
import styles from "./about.module.css";

type Person = Website["about"]["team"][number];

export async function generateMetadata() {
  const { about } = await getSite();
  return pageMeta("/about", about.seoTitle, about.seoDescription);
}

function Profile({ person }: { person: Person }) {
  return (
    <article className={styles.profile}>
      <div>
        <h3>{person.name}</h3>
        <p className={styles.role}>{person.role}</p>
        {person.laserSafetyOfficer && <p className={styles.lso}>Laser Safety Officer (LSO)</p>}
      </div>
      {person.description && <p>{person.description}</p>}
    </article>
  );
}

export default async function About() {
  const site = await getSite();
  const { about, brand } = site;
  const founders = about.team.filter((person) => person.founder);
  const crew = about.team.filter((person) => !person.founder);
  const profile = (person: Person, i: number) => <Profile key={i} person={person} />;
  return (
    <main id="main" className={styles.company}>
      <Trail site={site} label={about.title} path="/about" />
      <Structured
        value={{
          "@context": "https://schema.org",
          "@type": "AboutPage",
          name: about.title,
          description: about.description,
          url: brand.url + "/about",
          about: { "@id": brand.url + "/#organization" },
          mentions: about.team.map((person) => ({
            "@type": "Person",
            name: person.name,
            jobTitle: person.laserSafetyOfficer ? [person.role, "Laser Safety Officer"] : person.role,
            worksFor: { "@id": brand.url + "/#organization" },
          })),
        }}
      />
      <header className={styles.intro}>
        <div className={styles.wrap}>
          <span className={styles.eyebrow}>{brand.location}</span>
          <h1>{about.headline}</h1>
          <p>{about.description}</p>
        </div>
      </header>
      <section className={styles.process}>
        <div className={styles.wrap}>
          <h2>{about.heading}</h2>
          <div>
            {about.story.map((text, i) => (
              <p key={i}>{text}</p>
            ))}
          </div>
        </div>
      </section>
      <section className={styles.principles}>
        <div className={styles.wrap}>
          <h2>{about.principlesHeading}</h2>
          <div>
            {about.principles.map((item, i) => (
              <article key={i}>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      {about.showStats && about.stats.length > 0 && (
        <dl className={styles.stats}>
          {about.stats.map((stat, i) => (
            <div key={i}>
              <dt>{stat.label}</dt>
              <dd>{stat.figure}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className={`${styles.wrap} ${styles.roster}`}>
        {founders.length > 0 && (
          <section>
            <h2>{about.teamHeading}</h2>
            <div className={styles.people}>{founders.map(profile)}</div>
          </section>
        )}
        {crew.length > 0 && (
          <section>
            <h2>{about.crewHeading}</h2>
            <div className={styles.people}>{crew.map(profile)}</div>
          </section>
        )}
      </div>
      <section className={styles.closing}>
        <div className={styles.wrap}>
          <h2>{about.closing.title}</h2>
          <p>{about.closing.description}</p>
          <Link className="hb-button" href={about.closing.button.href}>
            {about.closing.button.label}
          </Link>
        </div>
      </section>
    </main>
  );
}
