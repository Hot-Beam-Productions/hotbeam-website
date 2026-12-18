// Exercise only the opt-in loopback preview. No account or delivery credentials.
import assert from "node:assert/strict";
import { readFileSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";
const root = "http://127.0.0.1:3210";
const admin = await fetch(root + "/api/admin/content").then((r) => r.json());
assert.equal(admin.local, true, "Start npm run preview first. Never test against live intake.");
assert.equal(admin.editor.canReadInquiries, true);
const browser = await chromium.launch({ channel: process.env.HB_BROWSER_CHANNEL || "chrome" });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(12500);
const runId = randomUUID().slice(0, 8);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
async function go(path) {
  const r = await page.goto(root + path, { waitUntil: "domcontentloaded" });
  assert.equal(r.status(), 200, path);
  await page.locator("h1").first().waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + " overflows");
}
async function checkImageFrames(images, fit) {
  // A lazy photo far below a mobile viewport may never begin loading until it is approached.
  for (const image of await images.all()) {
    if (await image.evaluate((el) => el.loading === "lazy" && !el.complete)) {
      await image.scrollIntoViewIfNeeded();
    }
  }
  const results = await images.evaluateAll((list) =>
    Promise.all(
      list.map(async (image) => {
        await image.decode();
        const box = image.getBoundingClientRect();
        const frame = image.parentElement.getBoundingClientRect();
        return {
          src: new URL(image.currentSrc).pathname,
          fit: getComputedStyle(image).objectFit,
          inside:
            box.width > 0 &&
            box.height > 0 &&
            box.left >= frame.left - 1 &&
            box.right <= frame.right + 1 &&
            box.top >= frame.top - 1 &&
            box.bottom <= frame.bottom + 1,
        };
      }),
    ),
  );
  assert(results.length > 0, "Missing photos on " + page.url());
  for (const result of results) {
    assert.equal(result.fit, fit, result.src);
    assert(result.inside, "Photo escaped its frame on " + page.url());
  }
}
async function complete(label) {
  const fields = page.locator(".hb-inquire form");
  await fields.locator('[name="name"]').fill("Preview " + runId);
  await fields.locator('[name="email"]').fill("planner@example.test");
  await fields.locator('[name="message"]').fill(label);
  await fields.locator("[type=submit]").click();
  await page.locator(".hb-thanks").waitFor();
  assert.match(await page.locator(".hb-thanks").innerText(), /three business days/);
}
const send = async (data) => page.request.post(root + "/api/admin/content", { data });
try {
  // Simulate arrivals without sending any events or inquiries to real providers.
  for (const [slug, query, referrer, source, eventLabel] of [
    ["conference-av", "?utm_source=chatgpt.com", "", "ai", "Corporate Events"],
    ["college-concerts", "", "https://www.perplexity.ai/", "ai", "Concerts & Touring"],
    ["conference-av", "?utm_source=claude.ai", "", "ai", "Corporate Events"],
    ["college-concerts", "", "https://www.google.com/", "organic", "Concerts & Touring"],
    ["conference-av", "?utm_medium=cpc", "https://chatgpt.com/", "paid", "Corporate Events"],
  ]) {
    const buyer = await browser.newPage({ viewport: { width: 390, height: 844 } });
    buyer.setDefaultTimeout(12500);
    try {
      await buyer.route("**/api/visits", (route) => route.fulfill({ status: 204 }));
      await buyer.route("**/api/inquiries", (route) => route.fulfill({ json: { success: true } }));
      const arrival = buyer.waitForRequest("**/api/visits");
      await buyer.goto(root + "/" + slug + query, { referer: referrer || undefined });
      const first = (await arrival).postDataJSON();
      assert.equal(first.source, source);
      assert.equal(first.landingPage, "/" + slug);
      await buyer.locator("main a.hb-button").first().click();
      await buyer.waitForURL("**/contact?**");
      assert.equal(await buyer.locator('[name="eventType"]').inputValue(), eventLabel);
      await buyer.locator('[name="name"]').fill("Preview planner");
      await buyer.locator('[name="email"]').fill("planner@example.test");
      await buyer.locator('[name="message"]').fill("Quote request");
      const submission = buyer.waitForRequest("**/api/inquiries");
      await buyer.locator('[type="submit"]').click();
      const body = (await submission).postDataJSON();
      assert.equal(body.source, source);
      assert.equal(body.landingPage, first.landingPage);
      assert.equal(body.eventType, eventLabel);
    } finally {
      await buyer.close();
    }
  }
  const legacy = await browser.newPage();
  try {
    await legacy.route("**/api/visits", (route) => route.fulfill({ status: 204 }));
    await legacy.goto(root + "/contact?item=High-Power%2010W%20RGB%20Laser%20Projector#contact-form");
    await legacy.locator("#contact-form").waitFor();
    assert.match(await legacy.locator(".hb-model").innerText(), /10W RGB Laser Projector/);
  } finally {
    await legacy.close();
  }
  console.log("Passed organic, AI and paid attribution, event selection and legacy rental checks.");
  // A very quick click can reach the story before the landing page hydrates.
  const cold = await browser.newPage();
  try {
    await cold.route("**/_next/static/**/*.js*", (route) => route.abort());
    await cold.goto(root + "/corporate-events?utm_medium=cpc&utm_campaign=corporate-test", {
      waitUntil: "domcontentloaded",
    });
    await cold.unrouteAll();
    const visit = cold.waitForRequest("**/api/visits", { timeout: 12000 });
    await cold
      .getByRole("link", { name: /Mountaintop laser projection/i })
      .first()
      .click();
    const first = (await visit).postDataJSON();
    assert.equal(first.landingPage, "/corporate-events");
    assert.equal(first.source, "paid");
    assert.equal(first.campaign, "corporate-test");
  } finally {
    await cold.close();
  }
  await go("/corporate-events?utm_medium=cpc&utm_campaign=corporate-test");
  await page
    .getByRole("link", { name: /Mountaintop laser projection/i })
    .first()
    .click();
  await page.waitForURL("**/work/private-client-*");
  await page.locator('main a[href^="/contact?type=production"]').first().click();
  await page.waitForURL("**/contact?**");
  assert.equal(await page.locator('[name="eventType"]').inputValue(), "Corporate Events");
  await complete("Please send an event proposal.");
  await go("/rentals/unity-elite-pro-40-fb4");
  await page.getByRole("img", { name: "Unity Elite 40 Pro FB4 IP65" }).evaluate((image) => image.decode());
  await page.locator('main a[href*="item="]').first().click();
  await page.waitForURL("**/contact?**");
  assert.match(await page.locator("main").innerText(), /verify qualifications privately/);
  await complete("Two units without an operator.");
  await go("/contact");
  await page.getByRole("button", { name: "General contact" }).click();
  assert.equal(await page.locator('[name="eventType"]').count(), 0);
  await complete("General question.");
  const { records } = await fetch(root + "/api/admin/inquiries").then((r) => r.json());
  const own = records.filter((v) => v.name === "Preview " + runId);
  assert.equal(own.length, 3);
  assert.equal(new Set(own.map((i) => i.id)).size, 3);
  for (const r of own) {
    assert.equal(r.source, "paid");
    assert.equal(r.landingPage, "/corporate-events");
    assert.deepEqual(r.smsStatus, ["simulated", "simulated", "simulated"]);
    assert.equal(r.emailStatus, "simulated");
  }
  assert.equal(own.find((i) => i.type === "production").eventType, "Corporate Events");
  assert.match(own.find((i) => i.type === "rental").sourceItem, /Unity Elite 40 Pro FB4 IP65/);
  await go("/admin/inquiries");
  await page
    .getByText("Preview " + runId, { exact: false })
    .first()
    .waitFor();
  console.log("Passed three inquiry paths, source retention, simulated delivery and admin history.");
  const requests = [];
  const observe = (request) => requests.push(new URL(request.url()).pathname);
  page.on("request", observe);
  await go("/admin");
  await page.getByRole("heading", { name: "Business tools" }).waitFor();
  await page.getByText(/Latest .*inquir/).first().waitFor();
  assert.equal(await page.locator(".hb-service").count(), 5);
  assert.equal(await page.locator(".hb-service [data-state=verified]").count(), 0);
  assert(await page.locator(".hb-delivery dd").filter({ hasText: /simulated/ }).count() > 0);
  await page.getByRole("link", { name: "Pages", exact: true }).click();
  await page.getByRole("heading", { name: "Website pages" }).waitFor();
  await go("/admin/reports");
  const searchPanel = page.getByRole("region", { name: "Google Search Console" });
  await searchPanel.waitFor();
  page.off("request", observe);
  assert(requests.includes("/api/admin/inquiries/health"));
  assert(requests.includes("/api/admin/reports"));
  assert(!requests.includes("/api/admin/inquiries"), "Summary screens should not request the inbox");
  const links = await searchPanel.getByRole("link").evaluateAll((anchors) =>
    anchors.map((a) => ({ href: a.href, target: a.target, rel: a.rel })),
  );
  assert.equal(links.length, 4);
  for (const { href, target, rel } of links) {
    const url = new URL(href);
    assert.equal(url.origin, "https://search.google.com");
    assert.equal(url.searchParams.get("resource_id"), "sc-domain:hotbeamproductions.com");
    assert.equal(target, "_blank");
    assert.match(rel, /noreferrer/);
  }
  assert.equal(new URL(links[0].href).searchParams.get("breakdown"), "query");
  assert.equal(new URL(links[1].href).searchParams.get("breakdown"), "page");
  assert.equal(new URL(links[2].href).pathname, "/search-console/performance/search-analytics/ai");
  assert.equal(new URL(links[3].href).pathname, "/search-console/index");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("Passed private Search Console report links.");
  await go("/admin/edit/page%3Aproduction");
  const picks = page.locator(".hb-section").filter({ has: page.getByRole("heading", { name: "Featured rentals" }) });
  await picks.waitFor();
  const selected = () => picks.locator("select").evaluateAll((fields) => fields.map((field) => field.value));
  const original = await selected();
  assert.equal(original.length, 3);
  assert.equal(original[0], "unity-elite-pro-40-fb4");
  assert(await picks.locator("select").nth(1).locator('option[value="' + original[0] + '"]').isDisabled());
  await picks.getByRole("button", { name: "Move down" }).first().click();
  assert.deepEqual(await selected(), [original[1], original[0], original[2]]);
  await picks.getByRole("button", { name: "Move up" }).nth(1).click();
  await picks.getByRole("button", { name: "Remove item" }).last().click();
  await picks.getByRole("button", { name: "Add equipment" }).click();
  await picks.locator("select").last().selectOption(original[2]);
  assert.deepEqual(await selected(), original);
  assert.equal(await picks.getByRole("button", { name: "Add equipment" }).count(), 0);
  console.log("Passed featured rental selection, ordering and removal.");
  const key = "project:preview-" + runId;
  const start = admin.sections.find((s) => s.key === "project:omnom-a-sig-indiana-university").published;
  const entry = {
    ...start,
    id: key.slice(8),
    slug: key.slice(8),
    title: "Test draft " + runId,
    featured: true,
  };
  const upload = await page.request.post(root + "/api/upload", {
    multipart: {
      file: { name: "photo.webp", mimeType: "image/webp", buffer: readFileSync("public/reel/stage.webp") },
    },
  });
  assert.equal(upload.status(), 200);
  const { url } = await upload.json();
  assert.match(url, /^\/api\/media\/[0-9a-f-]{36}\.webp$/);
  entry.listingImageUrl = url;
  let revision = 0;
  try {
    const save = await send({ action: "save", key, revision, value: entry });
    assert.equal(save.status(), 200, await save.text());
    revision = (await save.json()).section.revision;
    assert.equal((await send({ action: "save", key, revision: 0, value: entry })).status(), 409);
    const { previewUrl } = await (await send({ action: "preview", key, revision })).json();
    assert.match(await (await page.request.get(root + previewUrl)).text(), new RegExp(entry.title));
    const workPreview = root + "/work" + new URL(previewUrl, root).search;
    const previewHtml = await (await page.request.get(workPreview)).text();
    assert(previewHtml.includes('src="' + url + '"'), "An editor can preview the private thumbnail");
    const publicWork = await (await fetch(workPreview)).text();
    assert(!publicWork.includes(entry.title) && !publicWork.includes(url), "Draft stays off public Our Work");
    assert.equal((await fetch(root + previewUrl)).status, 404, "Preview must require a cookie");
    assert.equal((await page.request.get(root + "/work/" + entry.slug)).status(), 404);
    assert.doesNotMatch(await (await fetch(root + "/sitemap.xml")).text(), new RegExp(entry.slug));
    assert.equal((await fetch(root + url)).status, 404, "Draft image must stay private");
    assert.equal((await page.request.get(root + url)).status(), 200, "An editor can view draft media");
    console.log("Passed private preview, media access, concurrent edit and sitemap checks.");
  } finally {
    unlinkSync(".hotbeam/media/" + url.split("/").pop());
    if (revision) assert.equal((await send({ action: "discard", key, revision })).status(), 200);
  }
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await go("/");
    await checkImageFrames(page.locator('.hb-stories img[src*="/shows/omnom/"]'), "cover");
    await checkImageFrames(page.locator('.hb-stories img[src*="/shows/crested-butte/"]'), "cover");
    const video = page.locator(".hb-reel video");
    await page.getByRole("button", { name: "Pause showreel" }).click();
    assert(await video.evaluate((v) => v.paused && v.muted && v.loop && v.playsInline && v.videoWidth > 0));
    assert.deepEqual(
      await video.evaluate((v) => [v.videoWidth, v.videoHeight]),
      width <= 700 ? [1280, 922] : [1920, 800],
    );
    const loop = await video.evaluate((v) => new URL(v.currentSrc).pathname);
    assert.equal(loop, width <= 700 ? "/reel/show-loop-mobile.mp4" : "/reel/show-loop.mp4");
    await page.getByRole("button", { name: "Play showreel" }).click();
    await page.getByRole("button", { name: "Pause showreel" }).waitFor();
    if (width === 390) {
      for (const [w, h] of [
        [844, 390],
        [390, 844],
      ]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForFunction(
          (name) => {
            const player = document.querySelector(".hb-reel video");
            return player?.currentSrc.includes(name) && !player.paused && player.readyState >= 2;
          },
          w > h ? "show-loop.mp4" : "show-loop-mobile.mp4",
        );
      }
    }
    assert.deepEqual(await page.locator(".hb-markets a").allTextContents(), [
      "Concerts & Touring",
      "Corporate Events",
      "Festivals",
    ]);
    if (width < 700) {
      await page.getByRole("button", { name: "Menu" }).click();
      await page.locator(".hb-links").waitFor();
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".hb-links").isVisible(), false);
    }
    const rentals = page.locator(".hb-rent");
    await rentals.scrollIntoViewIfNeeded();
    if (width === 1440) {
      // Simulate new markup arriving before the backdrop stylesheet.
      await rentals.locator("picture").evaluate((el) => el.removeAttribute("class"));
    }
    await rentals.locator("img").evaluate((image) => image.decode());
    assert.equal(
      await rentals.locator("img").evaluate((image) => getComputedStyle(image).objectFit),
      "cover",
    );
    await rentals.getByRole("link", { name: "Browse equipment" }).click();
    await page.waitForURL("**/rentals");
    await go("/production");
    const gear = page.locator(".hb-equipment-links a");
    assert.equal(await gear.count(), 3);
    await checkImageFrames(gear.locator("img"), "contain");
    await gear.filter({ hasText: "CDJ-3000X" }).click();
    await page.waitForURL("**/rentals/alpha-theta-cdj-3000x-professional-dj-multi-player");
    await page.locator("main a.hb-button").click();
    await page.waitForURL("**/contact?**");
    assert.match(await page.locator(".hb-model").innerText(), /CDJ-3000X/);
    for (const [section, file] of [
      ["corporate-events", "corporate"],
      ["festivals", "festivals"],
    ]) {
      await go("/" + section);
      const hero = page.locator(".hb-event-hero");
      const image = hero.locator("img");
      await checkImageFrames(image, "cover");
      const src = await image.evaluate((el) => new URL(el.currentSrc).pathname);
      assert.equal(src, "/shows/banners/" + file + (width <= 700 ? "-small" : "") + ".webp");
      const picture = await image.boundingBox();
      const copy = await hero.locator("div").boundingBox();
      assert(
        width <= 700 ? picture.y + picture.height <= copy.y + 1 : copy.x + copy.width <= picture.x + 1,
        section + " image overlaps copy",
      );
      await hero.getByRole("link").click({ trial: true });
    }
    await go("/contact?type=rental");
    await go("/about");
    assert.equal(
      await page.locator("main article").getByText("Laser Safety Officer (LSO)", { exact: true }).count(),
      3,
    );
    assert.equal(await page.locator("main img").count(), 0);
    await go("/work");
    assert.equal(await page.locator('main a[href^="/work/"]').count(), 7);
    await go("/work/fisher-bloomington-speedway");
    const fisherPhotos = page.locator('main figure img[src*="/shows/fisher/"]');
    assert.equal(await fisherPhotos.count(), 2);
    await checkImageFrames(fisherPhotos, "cover");
    assert.match(await page.locator("main aside").innerText(), /Stage management/i);
    await go("/work/proppa-sae-boulder");
    assert.equal(
      await page.locator("main h1").textContent(),
      "Proppa at the University of Colorado Boulder",
    );
    assert.equal(await page.locator("main figure img").count(), 2);
    await checkImageFrames(page.locator("main figure img"), "cover");
    const gallery = page.locator("main figure img");
    for (const [slug, artist] of [
      ["omnom-a-sig-indiana-university", "omnom"],
      ["gudfella-hanger-new-orleans", "gudfella"],
    ]) {
      await go("/work/" + slug);
      assert.equal(await gallery.count(), 2);
      await checkImageFrames(gallery, "cover");
      const film = page.locator("main video[controls][playsinline][preload=none]:not([autoplay])");
      assert.equal(await film.getAttribute("poster"), "/shows/" + artist + "/highlights.webp");
      assert.equal(await film.getAttribute("src"), "/shows/" + artist + "/highlights.mp4");
      const bounds = await film.boundingBox();
      assert(bounds && Math.abs(bounds.width - bounds.height * 2) < 2, artist + " film aspect ratio");
      await page.getByRole("button", { name: /^Play highlights/ }).click();
      await page.waitForFunction(() => document.querySelector("main video")?.currentTime > 0);
      await film.evaluate((video) => video.pause());
    }
    await go("/work/private-client-timecoded-light-show-peak-crested-butte");
    assert.equal(await gallery.count(), 2);
    await checkImageFrames(gallery, "cover");
    await go("/rentals");
    await checkImageFrames(page.locator('main img[src*="prox-xt-sq656"]'), "contain");
    await checkImageFrames(page.locator('main img[src*="led-panel-500"]'), "contain");
    await checkImageFrames(page.locator('main img[src*="novastar-vx400"]'), "contain");
    await checkImageFrames(page.locator('aside img[src*="unity-elite-pro-40-fb4"]'), "contain");
  }
  await page.getByRole("searchbox").fill("10W");
  const reference = page.locator('main a[href="/rentals/high-power-10w-rgb-laser-projector"]');
  assert.match(await reference.innerText(), /reference photo only/i);
  await reference.click();
  await page.waitForURL("**/rentals/high-power-10w-rgb-laser-projector");
  await checkImageFrames(page.locator("main figure img"), "contain");
  assert.match(await page.locator("main figure figcaption").innerText(), /different model/);
  await go("/work/odd-mob-fox-boulder");
  const oddMobPhotos = page.locator('main figure img[src*="/shows/odd-mob/"]');
  assert.equal(await oddMobPhotos.count(), 2);
  await checkImageFrames(oddMobPhotos, "cover");
  assert.equal(await page.locator("main time").count(), 0);
  await go("/work/louis-the-child-new-years-eve-vail");
  assert.doesNotMatch(await page.locator("main").innerText(), /December|2026/);
  assert.match(await page.locator("main").innerText(), /managed production and operations/);
  await page.locator('main a[href^="/contact?type=production"]').first().click();
  await page.waitForURL("**/contact?**");
  assert.equal(await page.locator('[name="eventType"]').inputValue(), "Concerts & Touring");
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileFile = "**/reel/show-loop-mobile.mp4*";
  await page.route(mobileFile, (route) => route.fulfill({ status: 404 }));
  await go("/");
  await page.getByRole("button", { name: "Pause showreel" }).waitFor();
  assert.equal(
    await page.locator(".hb-reel video").evaluate((v) => new URL(v.currentSrc).pathname),
    "/reel/show-loop.mp4",
  );
  await page.unroute(mobileFile);
  await page.setViewportSize({ width: 1440, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await go("/");
  await page.getByRole("button", { name: "Play showreel" }).waitFor();
  assert(await page.locator(".hb-reel video").evaluate((v) => v.paused && !!v.poster));
  await page.getByRole("button", { name: "Play showreel" }).click();
  await page.getByRole("button", { name: "Pause showreel" }).waitFor();
  await go("/admin/edit/home");
  await page.getByText("Photography & video", { exact: true }).first().click();
  await page.getByLabel("Poster image", { exact: true }).waitFor();
  await page.getByRole("textbox", { name: "Silent video loop (optional)", exact: true }).waitFor();
  const mobileLoop = page.getByRole("textbox", { name: "Mobile video loop (optional)", exact: true });
  await mobileLoop.waitFor();
  assert.match(await mobileLoop.inputValue(), /show-loop-mobile\.mp4/);
  await go("/admin/edit/about");
  await page.getByText("Daniel Mankin", { exact: true }).first().waitFor();
  const figures = page.getByRole("checkbox", { name: "Display company figures on the About page" });
  assert.equal(await figures.isChecked(), false);
  assert.equal(
    await page.getByRole("checkbox", { name: "Laser Safety Officer (LSO)", includeHidden: true }).count(),
    3,
  );
  await page.getByText("Camdan Mead", { exact: true }).first().click();
  assert.equal(
    await page.getByRole("textbox", { name: "Team portrait", exact: true, includeHidden: true }).count(),
    0,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Passed navigation, showreel playback, reduced motion, admin controls, equipment photography and responsive layouts.",
  );
} finally {
  await browser.close();
}
