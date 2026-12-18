import rentalRedirects from "@/data/rental-redirects.json";
import type { ProjectItem, RentalItem, ServiceCategory } from "@/lib/types";

export const services: Record<ServiceCategory, string> = {
  lasers: "Lasers",
  lighting: "Lighting",
  video: "Video",
  "audio-dj": "Audio & DJ",
  staging: "Staging",
  rigging: "Rigging",
  power: "Power",
  sfx: "Special effects",
  atmospherics: "Atmospherics",
};

const events = [
  { path: "concerts-touring", label: "Concerts & touring", credit: "Concert" },
  { path: "corporate-events", label: "Corporate events", credit: "Corporate event" },
  { path: "festivals", label: "Festivals", credit: "Festival" },
];

export function referenceOnly(item: RentalItem) {
  return (
    !!item.imageUrl && (item.referencePhoto || /-reference\.(?:webp|jpe?g)$/i.test(item.imageUrl.split(/[?#]/)[0]))
  );
}

export function eventFor(project: ProjectItem) {
  return events.find(({ path }) => path === project.eventType);
}

export function productionInquiry(project: ProjectItem) {
  const event = eventFor(project);
  const query = new URLSearchParams({ type: "production" });
  if (event) query.set("event", event.path);
  if (project.services.length === 1 && ["lighting", "lasers", "video"].includes(project.services[0])) {
    query.set("service", project.services[0]);
  }
  return `/contact?${query}`;
}

export function rentalInquiry(item: RentalItem) {
  return `/contact?type=rental&item=${encodeURIComponent(item.slug)}`;
}

// Past quote links used names and slugs. Resolve only against visible inventory.
const formerRentals = new Map<string, string>([
  ...Object.entries(rentalRedirects),
  ["NovaStar VX400 LED Video Processor", "novastar-vx400"],
  ["Pangolin FB3 Laser Control Hardware", "pangolin-fb3-laser-control-hardware"],
  [
    "Able Archer 20W RGB Laser Projector (FB4 Integrated)",
    "able-archer-20w-rgb-laser-projector-fb4-integrated",
  ],
  ["CryoFX CO2 Jet", "cryofx-co2-jet"],
  ["Pioneer DJ DJM-A9 4-Channel Professional Mixer", "pioneer-dj-djm-a9-4-channel-professional-mixer"],
  ["Artfox IPStrobe M Motorized Strobe & Wash (IP65)", "artfox-ipstrobe-m-motorized-strobe-wash-ip65"],
  ["Artfox Matrix Hybrid CMY 460 Moving Head", "artfox-matrix-hybrid-cmy-460-moving-head"],
  ["Artfox Solar 7 Moving Zoom Wash", "artfox-solar-7-moving-zoom-wash"],
  ["Cryogenic CO2 Cannon Jet (Includes 75lb Siphon Tank)", "cryofx-co2-jet"],
  ["Artfox 1500W Professional Hazer", "artfox-1500w-professional-hazer"],
  ["3m (9.84ft) F34 Aluminum Square Truss", "3m-f34-aluminum-square-truss"],
  ["2m (6.56ft) F34 Aluminum Square Truss", "2m-f34-aluminum-square-truss"],
  ["F34 6-Way Junction Corner Block", "f34-6-way-junction-corner-block"],
  ["3x3ft Heavy-Duty F34 Base Plate", "3x3ft-heavy-duty-f34-base-plate"],
  ["2x2ft F34 Base Plate", "2x2ft-f34-base-plate"],
  ["1x1ft F34 Top Plate", "1x1ft-f34-top-plate"],
  ["24-inch Truss Arm Extension Pole (Boom Arm)", "24-inch-truss-arm-extension-pole-boom-arm"],
  ["Heavy-Duty Truss Lift / Crank Stand", "heavy-duty-truss-lift-crank-stand"],
  [
    "Artfox 4x4ft Modular Stage Deck (Adjustable Height)",
    "artfox-4x4ft-modular-stage-deck-adjustable-height",
  ],
  ["Artfox Stage Deck Stairs (Adjustable)", "artfox-easy-stage-stairs"],
  ["400A Three-Phase Power Distribution Rack", "400a-three-phase-power-distribution-rack"],
  ["50ft Socapex Extension Cable (19-Pin, 12 AWG)", "artfox-50ft-19-pin-socapex-extension"],
  ["Socapex Breakout Cable (19-Pin to 6x Edison)", "socapex-breakout-cable-19-pin-to-6x-edison"],
  ["Unity Elite Pro 40 FB4", "unity-elite-pro-40-fb4"],
  ["LightSpace Unicorn 40W FB4", "unity-elite-pro-40-fb4"],
  ["Alpha Theta CDJ-3000x Professional DJ Multi Player", "alpha-theta-cdj-3000x-professional-dj-multi-player"],
  [
    "6.5 x 9.8ft Premium LED Video Wall System (2.8mm) with Novastar VX400",
    "led-video-wall-panel-500mm-2-9mm",
  ],
  ["6.5 × 9.8 ft LED Video Wall (2.8 mm) with NovaStar VX400", "led-video-wall-panel-500mm-2-9mm"],
  ["High-Power 10W RGB Laser Projector", "high-power-10w-rgb-laser-projector"],
  ["1.5m (4.92ft) F34 Aluminum Square Truss", "2m-f34-aluminum-square-truss"],
]);

export function inquiryRental(items: RentalItem[], item: unknown) {
  if (typeof item !== "string" || !item) return;
  const slug = formerRentals.get(item) ?? item;
  return items.find((r) => !r.hidden && (r.slug === slug || r.name === item));
}

// Legacy entries used one of the three company logos in place of show photos.
export function usableMedia(url: string): boolean {
  return (
    Boolean(url?.trim()) && !/pub-XXXX|(?:^|\/)logo(?:-icon|-dark)?\.(png|jpe?g|webp)(?:[?#]|$)/i.test(url)
  );
}

export function projectMedia(project: Pick<ProjectItem, "mainImageUrl" | "gallery">) {
  return [...new Set([project.mainImageUrl, ...project.gallery].filter(usableMedia))];
}

// Only these edits have matching widescreen posters and no audio track.
export const highlightPosters = new Map([
  ["/shows/omnom/highlights.mp4", "/shows/omnom/highlights.webp"],
  ["/shows/gudfella/highlights.mp4", "/shows/gudfella/highlights.webp"],
]);

// Pin descriptions to the actual files so a replacement never inherits the old caption.
const showPhotos: Record<string, string> = {
  "/shows/fisher/bloomington-speedway.webp":
    "FISHER raising both arms above the DJ booth as the crowd at Bloomington Speedway cheers under red lights",
  "/shows/fisher/side-stage.webp":
    "Side-stage view of FISHER at the decks with white beams crossing above the crowd in Bloomington",
  "/shows/proppa/stage.webp":
    "Magenta lasers over the crowd during Proppa’s outdoor set at the University of Colorado Boulder",
  "/shows/proppa/booth.webp":
    "White lasers above the courtyard at the University of Colorado Boulder, seen from behind Proppa’s DJ booth",
  "/shows/crested-butte/projection.webp":
    "Violet, red and white laser beams fanning out above the field in Crested Butte",
  "/shows/crested-butte/ridgeline.webp":
    "Blue beams frame a red and gold laser animation below the mountain ridge in Crested Butte",
  "/shows/crested-butte/animation.webp":
    "A frame of the laser animation in blue and gold against the trees in Crested Butte",
  "/shows/omnom/indiana-university.webp":
    "Red lasers crossing above the crowd during OMNOM’s set at Indiana University",
  "/shows/omnom/stage.webp":
    "The stage before OMNOM’s set, with a central LED wall, blue light bars and overhead truss",
  "/shows/omnom/highlights.mp4":
    "OMNOM at Indiana University, from the crowd, behind the decks and above the stage. Silent video with flashing lights.",
  "/shows/gudfella/hangar.webp":
    "Pink and violet lasers framing GUDFELLA on the LED wall at The Hangar in New Orleans",
  "/shows/gudfella/booth.webp":
    "Blue spotlights over the audience at The Hangar, seen from behind GUDFELLA’s decks",
  "/shows/gudfella/highlights.mp4":
    "GUDFELLA at The Hangar in New Orleans, with moving lights and laser fans above the audience. Silent video with flashing lights.",
  "/shows/odd-mob/fox-theatre.webp":
    "White laser beams over the Fox Theatre crowd, seen from behind the DJ booth at Odd Mob",
  "/shows/odd-mob/audience.webp": "Blue laser beams over the front row at Odd Mob’s Fox Theatre show",
};

export function projectImageAlt(project: ProjectItem, src: string, index = 0) {
  return (
    showPhotos[src.split(/[?#]/)[0]] ??
    `${project.title} in ${project.location}${index ? `, view ${index + 1}` : ""}`
  );
}

function simplify(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("×", "x")
    .replace(/[^a-z0-9]/g, "");
}

// A search for 2m truss should match its length, never a 2mm wall thickness.
const metrePattern = /\b(\d+(?:\.\d+)?)\s*m(?:eters?|etres?)?\b/gi;

function metres(text: string) {
  return Array.from(text.matchAll(metrePattern), ([, length]) => Number(length));
}

export function findEquipment(items: RentalItem[], category: string, text: string) {
  const lengths = metres(text);
  const tokens = text.replace(metrePattern, " ").trim().split(/\s+/).map(simplify).filter(Boolean);
  return items.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (!tokens.length && !lengths.length) return true;
    const fields = [item.name, item.brand, services[item.category], item.description, ...item.specs];
    if (lengths.length) {
      const dimensions = metres(fields.join(" "));
      if (!lengths.every((length) => dimensions.includes(length))) return false;
    }
    const haystack = fields.map(simplify).join(" ");
    return tokens.every((token) => haystack.includes(token));
  });
}
