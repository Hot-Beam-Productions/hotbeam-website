// Inspect rendered public pages of the compiled application on loopback.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const host = "http://127.0.0.1:3211";
const origin = "https://www.hotbeamproductions.com";
const get = (path, extra = {}) => fetch(host + path, { redirect: "manual", ...extra });
const robots = await (await get("/robots.txt")).text();
assert.match(robots, /^Allow: \/api\/media\/$/m);
assert.match(robots, /^Disallow: \/admin/m);
assert.match(robots, /^Disallow: \/api\/$/m);
assert(robots.includes("Sitemap: " + origin + "/sitemap.xml"));
const sitemap = await (await get("/sitemap.xml")).text();
const addresses = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url);
const urls = new Set(addresses);
const staffPath = "/staff-alerts/consent";
assert(!urls.has(origin + staffPath));
const consent = await get(staffPath);
assert.equal(consent.status, 200);
const script = (await consent.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
assert.match(script, /name="robots" content="noindex/);
assert.doesNotMatch(script, /<form\b|<input\b|href="tel:/);
assert.doesNotMatch(script.replace(/<[^>]+>/g, " "), /\d{3}[-. ]?\d{3}[-. ]?\d{4}/);
for (const phrase of [
  'href="/privacy-policy"', 'href="/terms-of-use"', "Message and data rates may apply",
  "HELP", "STOP", "yes or no", "one automated text per new inquiry",
]) assert(script.includes(phrase), phrase);
assert.equal(urls.size, 59);
assert.equal(addresses.length, urls.size);
const data = JSON.parse(readFileSync("src/data/data.json", "utf8"));
for (const path of [
  "/",
  "/work",
  "/about",
  "/contact",
  "/rentals",
  "/conference-av",
  "/college-concerts",
  "/privacy-policy",
  "/terms-of-use",
  "/site-map",
  ...data.work.projects.map((p) => "/work/" + p.slug),
  ...data.rentals.items.map((p) => "/rentals/" + p.slug),
]) {
  assert(urls.has(origin + path), path);
}
const titles = new Set(),
  descriptions = new Set();
const relatedSpecialties = new Map([
  ["/corporate-events", "/conference-av"],
  ["/production", "/conference-av"],
  ["/lighting", "/conference-av"],
  ["/video", "/conference-av"],
  ["/work/fort-collins-video-wall", "/conference-av"],
  ["/concerts-touring", "/college-concerts"],
  ["/work/omnom-a-sig-indiana-university", "/college-concerts"],
  ["/work/proppa-sae-boulder", "/college-concerts"],
  ["/work/gudfella-chi-psi-boulder", "/college-concerts"],
]);
for (const url of urls) {
  const path = new URL(url).pathname;
  const res = await get(path, { headers: { "User-Agent": "Googlebot" } });
  assert.equal(res.status, 200, path);
  assert.doesNotMatch(res.headers.get("x-robots-tag") || "", /noindex|nosnippet|none/i, path);
  const html = await res.text();
  assert(!html.includes('href="' + staffPath + '"'), path + " links to unlisted script");
  if (path === "/privacy-policy") assert.match(html, /text messaging originator opt-in data and consent/);
  if (path === "/terms-of-use") {
    for (const phrase of ["Staff text alerts", "STOP", "HELP", "Message and data rates may apply", 'href="/privacy-policy"'])
      assert(html.includes(phrase), phrase);
  }
  assert.doesNotMatch(html, /info@hotbeamproductions\.com/i, path);
  assert.doesNotMatch(html, /\/shows\/banners\/load-in(?:-small)?\.webp/, path);
  assert.match(html, /mailto:contact@hotbeamproductions\.com/i, path);
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
  const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
  assert.ok(title && description, "Missing fields on " + path);
  assert(!titles.has(title), "Duplicate title " + title);
  assert(!descriptions.has(description), "Duplicate description " + description);
  titles.add(title);
  descriptions.add(description);
  assert.equal(new URL(html.match(/rel="canonical" href="([^"]+)"/)?.[1]).href, url, path + " canonical");
  if (path === "/") {
    assert.equal(title, "Colorado Live Event Production Company | Hot Beam Productions");
    assert.match(html, /based in Boulder, Colorado/);
  }
  if (path === "/conference-av") {
    assert.match(html, /class="hb-proposal-email" href="mailto:contact@hotbeamproductions\.com"/);
    assert(html.includes('href="/contact?type=production&amp;event=corporate-events"'));
  }
  if (path === "/concerts-touring") {
    assert(html.includes('href="/work/its-murph-mission-ballroom-lasers"'));
    assert(html.includes("Mission Ballroom in Denver"));
  }
  assert(!html.match(/<meta name="robots" content="noindex/), path);
  assert(!html.includes("we regularly work in Denver and Fort Collins"));
  if (path === "/about") {
    assert.doesNotMatch(html, /Core team members|States served/i);
    assert(html.includes("Camdan Mead"));
    assert.match(html, /Daniel Mankin/);
    assert.match(html, /Beau Davis/);
    assert.equal((html.match(/>Laser Safety Officer \(LSO\)<\/p>/g) || []).length, 3);
    assert.doesNotMatch(html, /FDA LSO|Technical Director|\/team\//);
    assert.doesNotMatch(html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? "", /<img\b/);
  }
  assert.doesNotMatch(html, /Coming up|Upcoming ·|Today ·|hb-next/);
  const visible = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(html, /lightspace|unicorn/i, path);
  if (["/lasers", "/rentals", "/site-map"].includes(path)) {
    assert(html.includes('href="/rentals/unity-elite-pro-40-fb4"'), path);
  }
  if (path === "/rentals/unity-elite-pro-40-fb4") {
    assert.match(title, /Unity Elite 40 Pro FB4 IP65 Laser Rental/);
    assert.match(visible, /Unity Elite 40 Pro FB4 IP65/);
    assert.match(visible, /IP65-rated, water-resistant housing/);
    assert.match(visible, /protected against water jets/);
    assert.match(description, /water-resistant.*IP65/i);
    assert.doesNotMatch(visible, /waterproof|submersible/i);
    assert(html.includes(origin + "/equipment/unity-elite-pro-40-fb4.webp"));
    assert(html.includes("item=unity-elite-pro-40-fb4"));
  }
  assert.doesNotMatch(html, /\bCU Boulder\b/i, path);
  if (["/work", "/college-concerts", "/work/proppa-sae-boulder", "/site-map"].includes(path)) {
    assert.match(visible, /Proppa at the University of Colorado Boulder/, path);
  }
  assert.doesNotMatch(visible, /©\s*\d{4}|\b20\d\d-\d\d-\d\d\b|\b[A-Z][a-z]+ (?:\d{1,2}, )?20\d\d\b/, path);
  assert.doesNotMatch(html, /<time\b|2026-12-31|2025-03-29|2025-10-22|2024-11-16/, path);
  if (path === "/work/louis-the-child-new-years-eve-vail") {
    assert.match(html, /managed production and operations/);
    assert.match(visible, /supplied the lasers/);
  }
  if (path === "/lasers") assert.match(visible, /supplied the lasers/);
  if (path === "/work/fisher-bloomington-speedway") {
    assert.match(visible, /stage management for FISHER/);
    assert(!html.includes("2026-10-29"));
    assert(html.includes(origin + "/shows/fisher/bloomington-speedway.webp"));
    assert(html.includes("/shows/fisher/side-stage.webp"));
    assert(html.includes('href="https://www.instagram.com/victorylapindiana/p/DfIV1Gtlrgh/"'));
  }
  if (["/concerts-touring", "/production", "/site-map"].includes(path)) {
    assert(html.includes('href="/work/fisher-bloomington-speedway"'), path);
  }
  if (path === "/work/omnom-a-sig-indiana-university") {
    assert(html.includes(origin + "/shows/omnom/indiana-university.webp"));
  }
  if (path === "/work/gudfella-hanger-new-orleans") {
    assert(html.includes(origin + "/shows/gudfella/hangar.webp"));
    assert(html.includes("/shows/gudfella/booth.webp"));
  }
  if (path === "/work/gudfella-chi-psi-boulder") {
    assert(!html.includes("/shows/gudfella/"), "Keep New Orleans media off the Boulder page");
  }
  if (path === "/work/odd-mob-fox-boulder") {
    assert(html.includes(origin + "/shows/odd-mob/fox-theatre.webp"));
  }
  if (path === "/work/proppa-sae-boulder") {
    assert.match(title, /Proppa at the University of Colorado Boulder/);
    assert(html.includes(origin + "/shows/proppa/stage.webp"));
    assert(html.includes("/shows/proppa/booth.webp"));
  }
  if (path === "/rentals/high-power-10w-rgb-laser-projector") {
    assert.match(html, /Reference photo only/);
    assert.doesNotMatch(html, /\b(?:generic|unity|starshine)\b/i);
    assert.doesNotMatch(html, /<meta [^>]*content="[^"]*10w-rgb-projector-reference/);
  }
  if (path === "/work") {
    const featured = [...html.matchAll(/<a\b[^>]*?href="(\/work\/[^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(featured, [
      "/work/louis-the-child-new-years-eve-vail",
      "/work/fisher-bloomington-speedway",
      "/work/omnom-a-sig-indiana-university",
      "/work/private-client-timecoded-light-show-peak-crested-butte",
      "/work/foam-wonderland-denver",
      "/work/proppa-sae-boulder",
      "/work/gudfella-hanger-new-orleans",
    ]);
    for (const project of data.work.projects.filter((p) => p.featured && p.listingImageUrl)) {
      assert(html.includes('src="' + project.listingImageUrl + '"'), project.slug + " thumbnail");
    }
  }
  assert(!html.match(/\bbunt\b|one business day|Denver-based|book now|under construction/i), path);
  assert.equal(html.match(/<h1[ >]/g)?.length, 1, path + " h1");
  const structured = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (match) => JSON.parse(match[1]),
  );
  assert(structured.length > 0, path + " structured data");
  const org = structured
    .flatMap((node) => node["@graph"] || [])
    .find((node) => node["@type"] === "Organization");
  assert.equal(org?.["@id"], origin + "/#organization", path);
  assert.equal(org.email, data.brand.email);
  assert.equal(org.telephone, data.brand.phoneHref);
  assert(!org.address, "Service-area company has no public address");
  for (const name of ["Boulder", "Denver", "Fort Collins", "Colorado", "United States"]) {
    assert(
      org.areaServed.some((place) => place.name === name),
      name,
    );
  }
  const specialty = relatedSpecialties.get(path);
  if (specialty || path.startsWith("/work/")) {
    const related = html.match(/<nav[^>]*aria-label="Related services"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || "";
    const links = [...related.matchAll(/href="(\/(?:conference-av|college-concerts))"/g)].map((m) => m[1]);
    assert.deepEqual(links, specialty ? [specialty] : [], path);
  }
  if (path === "/work/fort-collins-video-wall") {
    const project = structured.find((node) => node["@type"] === "CreativeWork");
    assert(!project.about.some((service) => service.url === origin + "/conference-av"));
  }
  if (path === "/video" || path === "/conference-av") {
    assert(html.includes('href="/rentals/led-video-wall-panel-500mm-2-9mm"'));
    assert(html.includes('href="/rentals/novastar-vx400"'));
  }
  if (path.startsWith("/work/")) {
    const project = structured.find((node) => node["@type"] === "CreativeWork");
    assert.equal(project?.["@id"], url + "#project");
    if (path === "/work/fisher-bloomington-speedway") {
      assert.equal(project.contributor?.["@id"], org["@id"]);
      assert.equal(project.creator, undefined);
    }
  }
  if (html.includes("data-dept=")) {
    const main = html.match(/<main\b[\s\S]*?<\/main>/)?.[0] ?? "";
    const links = [...main.matchAll(/<a\b[^>]*?href="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(links.filter((href) => href.startsWith("/contact?type=production")).length, 1, path);
    assert.match(main, />Request a proposal<\/a>/, path);
    const picks = links.filter((href) => href.startsWith("/rentals/"));
    assert(picks.length <= 3 && new Set(picks).size === picks.length, path);
    const service = structured.find((node) => node["@type"] === "Service");
    assert.equal(service?.["@id"], url + "#service");
    assert.equal(service.provider["@id"], org["@id"]);
    if (path === "/production") {
      const hero = "/shows/banners/omnom-production.webp";
      assert(main.includes('src="' + hero + '"'));
      assert(main.includes("/shows/banners/omnom-production-small.webp"));
      assert(html.includes('property="og:image" content="' + origin + hero + '"'));
      assert.equal(service.image, origin + hero);
      assert.deepEqual(picks, [
        "/rentals/unity-elite-pro-40-fb4",
        "/rentals/alpha-theta-cdj-3000x-professional-dj-multi-player",
        "/rentals/artfox-matrix-hybrid-cmy-460-moving-head",
      ]);
    }
    for (const credit of service.subjectOf || []) {
      assert(urls.has(credit.url));
      if (credit.url === origin + "/work/fisher-bloomington-speedway") {
        assert.match(credit.description, /stage management for FISHER/);
        assert.match(visible, /stage management for FISHER/);
      }
      assert.equal(links.filter((href) => href === new URL(credit.url).pathname).length, 1, credit.url);
    }
  }
  assert.doesNotMatch(JSON.stringify(structured), /-reference\.webp|led-panel-500\.webp/);
  const rental = data.rentals.items.find((item) => path === "/rentals/" + item.slug);
  if (rental?.referencePhoto) {
    assert.match(html, /Reference photo only/);
    assert.doesNotMatch(html, /<meta [^>]*content="[^"]*(?:-reference\.webp|led-panel-500\.webp)/);
    assert.equal(structured.find((node) => node["@type"] === "Service")?.image, undefined);
  }
  if (path === "/rentals/2m-f34-aluminum-square-truss") {
    assert.match(html, /prox-xt-sq656\.webp/);
    assert.doesNotMatch(html, /Reference photo only/);
  }
  for (const [, href] of html.matchAll(/<a\b[^>]*?href="(\/[^"]*)"/g)) {
    const dest = new URL(href, origin);
    assert(urls.has(origin + dest.pathname), "Broken link " + path + " -> " + href);
  }
}
for (const bot of ["bingbot", "OAI-SearchBot", "PerplexityBot", "Claude-SearchBot"]) {
  for (const page of [
    "/",
    "/corporate-events",
    "/conference-av",
    "/college-concerts",
    "/lasers",
    "/video",
    "/rentals",
  ]) {
    const res = await get(page, { headers: { "User-Agent": bot } });
    assert.equal(res.status, 200, bot + " " + page);
    assert.doesNotMatch(res.headers.get("x-robots-tag") || "", /noindex|nosnippet|none/i);
    const html = await res.text();
    assert.match(html, /<main[\s\S]*?<h1[ >][\s\S]*?<\/h1>/);
    const head = html.slice(0, html.indexOf("</head>"));
    const canonical = head.match(/rel="canonical" href="([^"]+)"/)?.[1];
    assert.ok(canonical, "Missing canonical for " + bot + " " + page);
    assert.equal(new URL(canonical).href, new URL(page, origin).href, bot + " " + page);
    assert.doesNotMatch(html, /<meta name="robots" content="(?:noindex|nosnippet)/);
  }
}
for (const item of data.rentals.items.filter((item) => item.imageUrl.startsWith("/equipment/"))) {
  const res = await get(item.imageUrl);
  assert.equal(res.status, 200);
  assert.equal(/noindex/.test(res.headers.get("x-robots-tag") || ""), !!item.referencePhoto, item.slug);
}
const tank = "cryogenic-co2-cannon-jet-includes-75lb-siphon-tank";
assert(!urls.has(origin + "/rentals/" + tank));
for (const prefix of ["/rentals/", "/admin/rentals/"]) {
  const response = await get(prefix + tank);
  assert.equal(response.status, 308);
  assert.equal(new URL(response.headers.get("location"), host).pathname, prefix + "cryofx-co2-jet");
}
assert(!urls.has(origin + "/rentals/lightspace-unicorn-40w-fb4"));
for (const prefix of ["/rentals/", "/admin/rentals/"]) {
  const oldLaser = await get(prefix + "lightspace-unicorn-40w-fb4?utm_source=show");
  assert.equal(oldLaser.status, 308);
  const newLaser = new URL(oldLaser.headers.get("location"), host);
  assert.equal(newLaser.pathname, prefix + "unity-elite-pro-40-fb4");
  assert.equal(newLaser.searchParams.get("utm_source"), "show");
}
const oldTruss = await get("/rentals/1-5m-f34-aluminum-square-truss");
assert.equal(oldTruss.status, 308);
assert.equal(
  new URL(oldTruss.headers.get("location"), host).pathname,
  "/rentals/2m-f34-aluminum-square-truss",
);
assert(!urls.has(origin + "/rentals/1-5m-f34-aluminum-square-truss"));
const formerWall = "/rentals/premium-led-video-wall-system-2-8mm-vx400";
const oldWall = await get(formerWall + "?utm_source=show");
assert.equal(oldWall.status, 308);
const newWall = new URL(oldWall.headers.get("location"), host);
assert.equal(newWall.pathname, "/rentals/led-video-wall-panel-500mm-2-9mm");
assert.equal(newWall.searchParams.get("utm_source"), "show");
assert(!urls.has(origin + formerWall));
assert.equal((await get("/work/bunt-shrine-la-lasers")).status, 308);
assert.equal((await get("/work/no-such-credit")).status, 404);
assert.equal((await get("/rentals/unknown")).status, 404);
assert.equal((await get("/admin")).headers.get("x-robots-tag")?.includes("noindex"), true);
assert.equal((await get("/api/admin/content")).status, 403);
assert.equal((await get("/api/admin/inquiries")).status, 403);
for (const path of ["integrations", "reports", "inquiries/health"]) {
  const result = await get("/api/admin/" + path);
  assert.equal(result.status, 403);
  assert.match(result.headers.get("cache-control") || "", /no-store/);
  assert.deepEqual(await result.json(), { success: false, error: "Access denied." });
}
assert.equal((await get("/api/cron/inquiries")).status, 403);
const directory = await (await get("/llms.txt")).text();
assert.match(directory, /fisher-bloomington-speedway.*stage management/);
assert.match(directory, /louis-the-child-new-years-eve-vail.*supplied the lasers/);
assert.match(directory, /contact@hotbeamproductions\.com/);
assert.match(directory, /Proppa at the University of Colorado Boulder/);
assert.doesNotMatch(directory, /one business day|Denver-based|\bbunt\b|\bCU Boulder\b/i);
console.log(
  "Checked " +
    urls.size +
    " canonical pages with unique titles and descriptions, valid structured data, links, retired pages and restricted routes.",
);
