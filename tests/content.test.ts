import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("each starting page, project and equipment record can round-trip through the editor", async (t) => {
  const root = process.cwd();
  const folder = mkdtempSync(join(tmpdir(), "hotbeam-content-"));
  Object.assign(process.env, { HB_LOCAL_PREVIEW: "1", NODE_ENV: "test" });
  delete process.env.VERCEL;
  process.chdir(folder);
  t.after(() => {
    process.chdir(root);
    rmSync(folder, { recursive: true, force: true });
  });
  const { editorSections, changeSection, previewSection, createPreview, editInput } = await import(
    "../src/lib/content-store"
  );
  const all = await editorSections();
  assert.equal(all.length, 61);
  assert.equal(all.filter((s) => s.key.startsWith("rental:")).length, 27);
  assert(all.some((s) => s.key === "rental:cryofx-co2-jet"));
  assert(!all.some((s) => s.key.includes("siphon-tank")));
  assert(all.some((s) => s.key === "rental:led-video-wall-panel-500mm-2-9mm"));
  assert(all.some((s) => s.key === "rental:novastar-vx400"));
  const retiredWall = "rental:premium-led-video-wall-system-2-8mm-vx400";
  assert(!all.some((s) => s.key === retiredWall));
  assert(!editInput.safeParse({ key: retiredWall, action: "save", revision: 0 }).success);
  for (const { key, published } of all) {
    const saved = await changeSection({ action: "save", key, value: published!, revision: 0 });
    const after = await changeSection({ action: "publish", key, revision: saved.revision });
    assert.deepEqual(after.published, published, key);
    assert.equal(after.draft, null);
  }
  await t.test("service pages inherit only missing rental selections and respect a cleared list", async () => {
    const { publishedSections } = await import("../src/lib/content-store");
    const key = "page:production";
    const defaults = all.find((s) => s.key === key)!.published!;
    const picks = defaults.featuredRentals as string[];
    assert.equal(picks.length, 3);
    // Simulate a published page and an unpublished draft from an older editor.
    const file = join(folder, ".hotbeam", "content.json");
    const stored = JSON.parse(readFileSync(file, "utf8"));
    const legacy = { ...defaults };
    delete legacy.featuredRentals;
    stored[key].published = { ...legacy, title: "Custom title" };
    stored[key].draft = { ...legacy, title: "Private title" };
    writeFileSync(file, JSON.stringify(stored));

    const read = async () => (await publishedSections()).find((s) => s.key === key)!.published!;
    let current = (await editorSections()).find((s) => s.key === key)!;
    assert.deepEqual(current.published, { ...defaults, title: "Custom title" });
    assert.deepEqual(current.draft, { ...defaults, title: "Private title" });
    assert.deepEqual(await read(), current.published);
    const { nonce, ticket } = createPreview(current);
    assert.deepEqual((await previewSection(nonce, ticket))?.published, current.draft);
    async function save(featuredRentals?: unknown) {
      const value = featuredRentals === undefined ? legacy : { ...legacy, featuredRentals };
      current = await changeSection({ key, action: "save", revision: current.revision, value });
    }
    async function publish() {
      current = await changeSection({ key, action: "publish", revision: current.revision });
    }
    await publish();
    assert.deepEqual((await read()).featuredRentals, picks);
    await assert.rejects(save([picks[0], picks[0]]), /three different/);
    await assert.rejects(save([...picks, "novastar-vx400"]), /three different/);
    await assert.rejects(save(["/rentals/novastar-vx400"]), /rental list/);
    await assert.rejects(save([null]), /content fields/);
    await save([""]);
    await assert.rejects(publish(), /empty rental slots/);
    const reordered = [picks[2], picks[0]];
    await save(reordered);
    await publish();
    assert.deepEqual((await read()).featuredRentals, reordered);
    await save([]);
    await save(); // A still-open legacy editor must preserve the explicit removal.
    await publish();
    assert.deepEqual((await read()).featuredRentals, []);
    assert.deepEqual((await editorSections()).find((s) => s.key === key)?.published?.featuredRentals, []);
  });
  await t.test("project Instagram links are optional and restricted to posts and reels", async () => {
    const key = "project:fisher-bloomington-speedway";
    const value = { ...all.find((s) => s.key === key)!.published! };
    assert.match(String(value.instagramPostUrl), /victorylapindiana\/p\//);
    for (const instagramPostUrl of ["https://instagram.com.example.org/p/123/", "https://instagram.com/"]) {
      await assert.rejects(
        changeSection({ key, action: "save", value: { ...value, instagramPostUrl }, revision: 2 }),
        /links and media addresses/,
      );
    }
    delete value.instagramPostUrl;
    await changeSection({ key, action: "save", value, revision: 2 });
  });
  await t.test("publishing one section keeps a different draft private and rejects stale edits", async () => {
    const key = "home",
      before = all.find((s) => s.key === key)!.published!;
    const title = "Still a draft";
    const saved = await changeSection({ action: "save", key, value: { ...before, title }, revision: 2 });
    const { nonce, ticket } = createPreview(saved);
    assert.equal((await previewSection(nonce, ticket))?.published?.title, title);
    assert.equal(await previewSection(nonce, ""), null);
    assert.equal(await previewSection("other", ticket), null);
    const other = all.find((p) => p.key === "rental:unity-elite-pro-40-fb4")!;
    const draft = await changeSection({
      action: "save",
      key: other.key,
      revision: 2,
      value: { ...other.published, hidden: true },
    });
    await changeSection({ action: "publish", key: other.key, revision: draft.revision });
    assert.deepEqual((await editorSections()).find((s) => s.key === key)?.published, before);
    await assert.rejects(changeSection({ key, action: "discard", revision: 2 }), /Another editor/);
    await changeSection({ key, action: "discard", revision: saved.revision });
    assert.equal(await previewSection(nonce, ticket), null);
  });
  await t.test("private corporate clients, retired credits, private pricing and links", async () => {
    const save = (key: string, extra: object) =>
      changeSection({
        action: "save",
        key,
        revision: 2,
        value: { ...all.find((s) => s.key === key)?.published, ...extra },
      });
    await assert.rejects(save("project:fort-collins-video-wall", { client: "Example company" }), /anonymous/);
    await assert.rejects(
      save("project:private-client-timecoded-light-show-peak-crested-butte", { client: "Another company" }),
      /anonymous/,
    );
    await assert.rejects(save("rental:pangolin-fb4-external", { description: "Rent for $99" }), /private/);
    await assert.rejects(
      save("navigation", { links: [{ href: "javascript:void(0)", label: "Link" }] }),
      /links/,
    );
    assert.equal(
      editInput.safeParse({ key: "project:bunt-shrine-la-lasers", action: "save", revision: 0 }).success,
      false,
    );
  });
  await t.test("company figures are opt-in and older About drafts remain editable", async () => {
    const key = "about";
    const original = all.find((s) => s.key === key)!.published!;
    assert.equal(original.showStats, false);
    const legacy = { ...original };
    delete legacy.showStats;
    const saved = await changeSection({ action: "save", key, value: legacy, revision: 2 });
    const enabled = await changeSection({
      action: "save",
      key,
      value: { ...legacy, showStats: true },
      revision: saved.revision,
    });
    assert.equal(enabled.published?.showStats, false);
    const published = await changeSection({ action: "publish", key, revision: enabled.revision });
    assert.equal(published.published?.showStats, true);
    assert.deepEqual(published.published?.stats, original.stats);
  });
  await t.test("Our Work thumbnails are optional private drafts and independent of project photos", async () => {
    const { referencesMedia } = await import("../src/lib/hb-media");
    const key = "project:omnom-a-sig-indiana-university";
    let current = (await editorSections()).find((s) => s.key === key)!;
    const legacy = { ...current.published! };
    delete legacy.listingImageUrl;
    const url = "/api/media/132899fc-20a7-487e-b843-b3167ae7f68d.webp";
    async function save(fields: Record<string, unknown>) {
      current = await changeSection({
        key,
        action: "save",
        revision: current.revision,
        value: { ...legacy, ...fields },
      });
    }
    await save({});
    for (const listingImageUrl of ["https://example.org/photo.webp", "//example.org/bad.jpg", "/clip.mp4?x=.webp"]) {
      await assert.rejects(save({ listingImageUrl }), /media addresses/);
    }
    const listingImageUrl = url + "?v=1#fp=32,50";
    await save({ listingImageUrl, featured: true });
    assert.equal(referencesMedia(current.published, url), false);
    const { nonce, ticket } = createPreview(current);
    assert.equal((await previewSection(nonce, ticket))?.published?.listingImageUrl, listingImageUrl);
    current = await changeSection({ key, action: "publish", revision: current.revision });
    assert.equal(current.published?.mainImageUrl, legacy.mainImageUrl);
    assert.deepEqual(current.published?.gallery, legacy.gallery);
    assert.equal(referencesMedia(current.published, url), true);
    assert.equal(referencesMedia({ ...current.published, hidden: true }, url), false);
    assert.equal(referencesMedia({ ...current.published, featured: false }, url), false);
    await save({ listingImageUrl: "" });
    current = await changeSection({ key, action: "publish", revision: current.revision });
    assert.equal(referencesMedia(current.published, url), false);
  });
  await t.test("mobile showreels are optional, validated and only public while published", async () => {
    const { referencesMedia } = await import("../src/lib/hb-media");
    const key = "home";
    let current = (await editorSections()).find((s) => s.key === key)!;
    const home = current.published!;
    const reel = home.reel as Record<string, string>;
    const url = "/api/media/132899fc-20a7-487e-b843-b3167ae7f68d.mp4";
    async function save(next: Record<string, string>) {
      current = await changeSection({
        key,
        action: "save",
        value: { ...home, reel: next },
        revision: current.revision,
      });
    }
    async function publish() {
      current = await changeSection({ key, action: "publish", revision: current.revision });
    }

    await assert.rejects(save({ ...reel, mobileVideoUrl: "https://example.org/a.mp4" }), /media addresses/);
    await save({ ...reel, mobileVideoUrl: "/unsupported.mov" });
    await assert.rejects(publish(), /MP4 or WebM/);
    await save({ ...reel, videoUrl: "", mobileVideoUrl: url });
    await assert.rejects(publish(), /main video loop/);

    await save({ ...reel, mobileVideoUrl: url + "?v=1" });
    assert.equal(referencesMedia(current.published, url), false);
    await publish();
    assert.equal(referencesMedia(current.published, url), true);
    await save({ ...reel, mobileVideoUrl: "" });
    await publish();
    assert.equal(referencesMedia(current.published, url), false);

    const { imageUrl, alt, videoUrl } = reel;
    await save({ imageUrl, alt, videoUrl });
    await publish();
    assert.deepEqual(current.published?.reel, { imageUrl, alt, videoUrl });
  });
});

test("an outage preserves published changes, excludes drafts and denies cached media authorization", async (t) => {
  const { publicationReader } = await import("../src/lib/content-store");
  const { seed, itemSection } = await import("../src/lib/catalogue-seed");
  t.mock.method(console, "error", () => {});
  const laser = seed.find((s) => s.key === "rental:unity-elite-pro-40-fb4")!;
  const credit = seed.find((s) => s.key === "project:fort-collins-video-wall")!;
  const retired = itemSection("project:bunt-shrine-la-lasers", { title: "Retired" });
  const draft = itemSection("project:test-unpublished", null);
  let offline = true;
  const read = publicationReader(async () => {
    if (offline) throw new Error("Offline");
    return {
      [laser.key]: { ...laser, revision: 7, draft: { description: "Private edits" } },
      [credit.key]: { ...credit, published: { ...credit.published, hidden: true } },
      [retired.key]: retired,
      [draft.key]: { ...draft, draft: { title: "Private edits" } },
    };
  });
  await assert.rejects(read(), /Offline/);
  offline = false;
  const current = await read();
  offline = true;
  const fallback = await read();
  assert.deepEqual(fallback, current);
  assert.deepEqual(
    fallback.filter((s) => s.key === laser.key).map((s) => s.revision),
    [7],
  );
  assert.equal(fallback.find((s) => s.key === credit.key)?.published?.hidden, true);
  assert.doesNotMatch(JSON.stringify(fallback), /bunt|Private edits|test-unpublished/i);
  await assert.rejects(read({ requireFresh: true }), /Offline/);
});
