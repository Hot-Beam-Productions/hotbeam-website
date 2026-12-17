// Run with npm test.
import assert from "node:assert/strict";
import { test } from "node:test";
import config from "../next.config";
import data from "../src/data/data.json";
import rentalRedirects from "../src/data/rental-redirects.json";
import { about } from "../src/data/pages";
import { retired } from "../src/lib/catalogue-seed";
import type { ProjectItem, RentalItem } from "../src/lib/types";
import {
  findEquipment,
  inquiryRental,
  productionInquiry,
  projectMedia,
  projectImageAlt,
  rentalInquiry,
  referenceOnly,
} from "../src/components/catalog/entries";

const projects = data.work.projects as ProjectItem[];
const items = data.rentals.items as RentalItem[];

test("each public catalog entry has a unique, stable address and usable related links", () => {
  for (const entries of [projects, items]) {
    assert.equal(new Set(entries.map(({ slug }) => slug)).size, entries.length);
    for (const entry of entries) {
      assert.match(entry.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      assert.equal(entry.slug, entry.id);
    }
  }
  assert.doesNotMatch(JSON.stringify(projects), /\bbunt\b/i);
  for (const item of items) {
    for (const related of item.frequentlyRentedTogether ?? []) {
      assert.ok(
        items.some(({ id }) => id === related),
        related,
      );
    }
    const url = new URL(rentalInquiry(item), "https://localhost");
    assert.equal(url.searchParams.get("item"), item.slug);
    assert.equal(inquiryRental(items, item.name), item);
    assert.equal(inquiryRental(items, url.searchParams.get("item")), item);
    assert.equal(url.searchParams.get("type"), "rental");
  }
});

test("the three team members have the correct jobs and LSO designation", () => {
  assert.deepEqual(
    about.team.map((m) => [m.name, m.role, m.laserSafetyOfficer]),
    [
      ["Daniel Mankin", "Co-Founder · Production Manager", true],
      ["Beau Davis", "Co-Founder · Laser Designer", true],
      ["Camdan Mead", "Operations Manager & Lighting Designer", true],
    ],
  );
});

test("the 10W illustration makes no model claim and stays out of brand search", () => {
  const unit = items.find((i) => i.id === "high-power-10w-rgb-laser-projector")!;
  assert.equal(unit.brand, "");
  assert.equal(referenceOnly(unit), true);
  assert.equal(referenceOnly({ ...unit, referencePhoto: false }), true);
  assert.equal(findEquipment([unit], "lasers", "unity").length, 0);
  assert.equal(findEquipment([unit], "lasers", "generic").length, 0);
  assert.deepEqual(findEquipment([unit], "lasers", "10w"), [unit]);
});

test("Vail is a production credit with retrospective copy and the original show date", () => {
  const show = projects.find((p) => p.performer === "Louis the Child")!;
  assert.equal(show.eventDate, "2026-12-31");
  assert(show.featured);
  assert.deepEqual(show.services, ["rigging", "lighting", "lasers"]);
  assert.match(show.description, /managed production and operations/);
  assert.match(show.description, /supplied the lasers/);
  assert.match(show.role ?? "", /laser equipment, laser design and operation/);
  assert.match(show.longDescription, /handled the rigging/);
  assert.match(show.seoDescription ?? "", /managed production/);
  assert.equal(productionInquiry(show), "/contact?type=production&event=concerts-touring");
});

test("FISHER credits stage management only and includes both Bloomington Speedway views", () => {
  const show = projects.find((p) => p.performer === "FISHER")!;
  assert(show.featured);
  assert.equal(show.role, "Stage management");
  assert.deepEqual(show.services, []);
  assert.equal(productionInquiry(show), "/contact?type=production&event=concerts-touring");
  const images = projectMedia(show);
  assert.equal(images.length, 2);
  for (const src of images) assert.match(projectImageAlt(show, src), /FISHER.*Bloomington/);
});

test("the old truss link redirects to the 2m rental and metre searches ignore wall thickness", async () => {
  const old = "1-5m-f34-aluminum-square-truss";
  const slug = "2m-f34-aluminum-square-truss";
  assert.equal(retired(old), true);
  assert.equal(JSON.stringify(items).includes(old), false);
  const redirect = (await config.redirects!()).find((rule) => rule.source === "/rentals/" + old);
  assert.equal(redirect?.destination, "/rentals/" + slug);
  assert.equal(redirect?.permanent, true);
  for (const query of ["2m truss", "2 m F34", "2 meters", "2.0 metres"]) {
    assert.deepEqual(
      findEquipment(items, "rigging", query).map((item) => item.slug),
      [slug],
    );
  }
  assert.deepEqual(findEquipment(items, "rigging", "1.5m"), []);
  const item = items.find((entry) => entry.slug === slug)!;
  assert.ok(item.specs.includes("Length: 2 m (6.56 ft)"));
  assert.equal(new URL(rentalInquiry(item), "https://localhost").searchParams.get("item"), slug);
  assert.equal(inquiryRental(items, "1.5m (4.92ft) F34 Aluminum Square Truss"), item);
});

test("retired items resolve to current inventory in admin, public pages and quotes", async () => {
  const rules = await config.redirects!();
  for (const [old, slug] of Object.entries(rentalRedirects)) {
    assert(retired(old));
    assert(!JSON.stringify(items).includes(old));
    assert.equal(inquiryRental(items, old)?.slug, slug);
    for (const prefix of ["/rentals/", "/admin/rentals/"]) {
      const rule = rules.find((entry) => entry.source === prefix + old);
      assert.equal(rule?.destination, prefix + slug);
      assert.equal(rule?.permanent, true);
    }
  }
  assert.doesNotMatch(JSON.stringify(items), /siphon|75\s?lb|12\s?awg/i);
  assert.equal(findEquipment(items, "all", "CO2").length, 1);
  assert.equal(inquiryRental(items, "CryoFX CO2 Jet")?.slug, "cryofx-co2-jet");
});

test("model searches distinguish the indoor wash and IP52 laser from the IP65 units", () => {
  const [archer] = findEquipment(items, "lasers", "Archer RGB 20000");
  assert.match(archer.specs.join(" "), /IP52/);
  assert.doesNotMatch(JSON.stringify(archer), /IP65/);
  const [wash] = findEquipment(items, "lighting", "Solar 7");
  assert.match(wash.specs.join(" "), /IP20/);
  assert.doesNotMatch(JSON.stringify(wash), /Solar IP 7|IP65/);
  assert.deepEqual(findEquipment(items, "lasers", "IP65").map((r) => r.brand), ["Unity"]);
  assert.deepEqual(findEquipment(items, "lighting", "IP65").map((r) => r.name), ["ArtFox IPStrobe M Artnet (IP65)"]);
});

test("ProX rigging, ArtFox power and the unmarked lift stay distinct", () => {
  assert.equal(findEquipment(items, "rigging", "ProX").length, 7);
  assert.equal(findEquipment(items, "power", "ArtFox").length, 3);
  assert.equal(findEquipment(items, "power", "ProX").length, 0);
  const lift = inquiryRental(items, "Heavy-Duty Truss Lift / Crank Stand")!;
  assert.equal(lift.brand, "");
  assert(referenceOnly(lift));
  assert.doesNotMatch(JSON.stringify(lift), /Global Truss|\d+\s*(ft|lbs?|kg)/i);
  for (const item of items) {
    assert.ok(item.imageUrl);
    assert.equal(!!referenceOnly(item), !!item.referencePhoto, item.slug);
  }
});

test("existing rental inquiries resolve to public models only", () => {
  const name = "High-Power 10W RGB Laser Projector";
  const laser = inquiryRental(items, name)!;
  assert.equal(laser.name, "10W RGB Laser Projector");
  assert.equal(inquiryRental([{ ...laser, hidden: true }], name), undefined);
  assert.equal(inquiryRental(items, ["not a model"]), undefined);
});

test("LED panels and the VX400 are separate rentals, and previous wall links lead to the panel", async () => {
  const old = "premium-led-video-wall-system-2-8mm-vx400";
  const panel = items.find((item) => item.slug === "led-video-wall-panel-500mm-2-9mm")!;
  const processor = items.find((item) => item.slug === "novastar-vx400")!;
  assert(retired(old));
  assert(!JSON.stringify(items).includes(old));
  assert.doesNotMatch(JSON.stringify([panel, processor]), /2\.8\s?mm|24-panel|6\.5 × 9\.8/);
  assert.equal(panel.imageUrl, "/equipment/led-panel-500.webp");
  assert.equal(referenceOnly(panel), true);
  assert.equal(processor.imageUrl, "/equipment/novastar-vx400.webp");
  assert(panel.frequentlyRentedTogether?.includes(processor.id));
  assert(processor.frequentlyRentedTogether?.includes(panel.id));
  for (const term of ["500x500mm", "500 × 500 mm", "2.9mm", "LED panel"]) {
    assert.deepEqual(findEquipment(items, "video", term), [panel]);
  }
  assert.deepEqual(findEquipment(items, "video", "NovaStar VX400"), [processor]);
  for (const item of [
    old,
    "6.5 x 9.8ft Premium LED Video Wall System (2.8mm) with Novastar VX400",
    "6.5 × 9.8 ft LED Video Wall (2.8 mm) with NovaStar VX400",
  ]) {
    assert.equal(inquiryRental(items, item), panel);
    assert.equal(inquiryRental([{ ...panel, hidden: true }, processor], item), undefined);
  }
  const rules = await config.redirects!();
  for (const prefix of ["/rentals/", "/admin/rentals/"]) {
    const rule = rules.find((rule) => rule.source === prefix + old);
    assert.equal(rule?.destination, prefix + panel.slug);
    assert.equal(rule?.permanent, true);
  }
});

test("matching equipment by model and spec tolerates spaces, casing and punctuation", () => {
  assert.equal(
    inquiryRental(items, "Alpha Theta CDJ-3000x Professional DJ Multi Player")?.name,
    "AlphaTheta CDJ-3000X DJ Player",
  );
  const laser = "unity-elite-pro-40-fb4";
  assert.deepEqual(
    findEquipment(items, "lasers", "40 w UNITY elite pro fb-4").map((item) => item.slug),
    [laser],
  );
  assert.equal(findEquipment(items, "lighting", "unity").length, 0);
  assert.equal(findEquipment(items, "all", "Unity Elite 40 Pro IP65").length, 1);
  assert.equal(findEquipment(items, "all", "").length, items.length);
  assert.ok(findEquipment(items, "lasers", "fb3").some((item) => item.brand === "Pangolin"));
});

test("the Unity replaces the LightSpace without breaking old rental inquiries", () => {
  const former = "lightspace-unicorn-40w-fb4";
  const unity = items.find((item) => item.slug === "unity-elite-pro-40-fb4")!;
  assert.equal(unity.brand, "Unity");
  assert.equal(unity.name, "Unity Elite 40 Pro FB4 IP65");
  assert.equal(unity.imageUrl, "/equipment/unity-elite-pro-40-fb4.webp");
  assert.equal(referenceOnly(unity), false);
  assert(retired(former));
  assert.doesNotMatch(JSON.stringify(items), /lightspace|unicorn/i);
  for (const value of [former, "LightSpace Unicorn 40W FB4", "Unity Elite Pro 40 FB4"]) {
    assert.equal(inquiryRental(items, value), unity);
    assert.equal(inquiryRental([{ ...unity, hidden: true }], value), undefined);
  }
});

test("credits never require a project photo or a made-up date", () => {
  const approved = "/work/mountain.webp";
  assert.deepEqual(
    projectMedia({
      mainImageUrl: "/logo-dark.jpg",
      gallery: ["/logo.png", "/logo-icon.png#fp=10,20", "", approved, approved],
    }),
    [approved],
  );
  assert.deepEqual(projectMedia({ mainImageUrl: "", gallery: [] }), []);
  const proppa = projects.find((p) => p.performer === "Proppa")!;
  assert.equal(proppa.eventDate, "");
  assert.equal(proppa.featured, true);
  assert.equal(proppa.title, "Proppa at the University of Colorado Boulder");
  for (const image of projectMedia(proppa)) {
    assert.match(projectImageAlt(proppa, image), /University of Colorado Boulder/);
  }
  assert.equal(projectMedia(proppa).length, 2);
});

test("corporate credits and the festival credit keep the approved scope through inquiry", () => {
  for (const [slug, event, service] of [
    ["private-client-timecoded-light-show-peak-crested-butte", "corporate-events", "lasers"],
    ["fort-collins-video-wall", "corporate-events", "video"],
    ["foam-wonderland-denver", "festivals", "lasers"],
  ]) {
    const project = projects.find((p) => p.slug === slug);
    assert.ok(project);
    if (event === "corporate-events") assert.equal(project.client, "Private corporate client");
    assert.deepEqual(project.services, [service]);
    const url = new URL(productionInquiry(project), "https://localhost");
    assert.equal(url.searchParams.get("type"), "production");
    assert.equal(url.searchParams.get("event"), event);
    assert.equal(url.searchParams.get("service"), service);
  }
  const omnom = projects.find((p) => p.performer === "OMNOM");
  assert.ok(omnom);
  assert.equal(omnom.eventDate, "2025-03-29");
  assert.match(projectImageAlt(omnom, omnom.mainImageUrl), /Red lasers/);
  assert.doesNotMatch(projectImageAlt(omnom, "/replacement.webp"), /Red lasers/);
  assert.match(omnom.longDescription, /audio partner/);
  assert.ok(
    ["laser", "video", "backline", "crew", "stage", "rigging"].every((word) =>
      (omnom.description + omnom.longDescription).includes(word),
    ),
  );
  assert.equal(productionInquiry(omnom), "/contact?type=production&event=concerts-touring");
});
