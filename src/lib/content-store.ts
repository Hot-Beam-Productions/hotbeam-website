import { FieldPath } from "@google-cloud/firestore";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getDb, isLocal } from "./hb-server";
import { isSupportedVideoUrl } from "./media-url";
import { seed, itemSection, retired, origin } from "./catalogue-seed";
import { projectTemplate, rentalTemplate, type ContentSection } from "./content-types";

type Values = Record<string, unknown>;
type Changes = Record<string, ContentSection>;
const path = join(/* turbopackIgnore: true */ process.cwd(), ".hotbeam", "content.json");
const defaults = new Map(seed.map((s) => [s.key, s]));
const newItem = /^(project|rental):[a-z0-9][a-z0-9-]{0,129}$/;
const allowed = (key: string) => (defaults.has(key) || newItem.test(key)) && !retired(key.split(":").pop()!);

export class ContentError extends Error {}

// Older service pages have no rental selection. An explicit empty list hides the section.
function withFeaturedRentals(section: ContentSection): ContentSection {
  if (!section.key.startsWith("page:")) return section;
  const fallback = defaults.get(section.key)?.published?.featuredRentals;
  if (!Array.isArray(fallback)) return section;
  const fill = (value: Values | null) =>
    value && value.featuredRentals === undefined ? { ...value, featuredRentals: [...fallback] } : value;
  return { ...section, published: fill(section.published), draft: fill(section.draft) };
}

function validatedShape(value: unknown, template: unknown, field = "content"): boolean {
  // A homepage saved before mobile cuts were supported only has a main loop.
  if (field === "mobileVideoUrl" && value === undefined) return true;
  // Older About pages predate the optional company figures display.
  if (field === "showStats" && value === undefined) return true;
  // Older projects may lack a social link or a dedicated Our Work thumbnail.
  if ((field === "instagramPostUrl" || field === "listingImageUrl") && value === undefined) return true;
  if (typeof template === "string") {
    if (typeof value !== "string" || value.length > 16000) return false;
    if (field === "href") return /^\/(?![\/\\])[^\s\\]*$/.test(value);
    if (field === "instagramUrl") return /^https:\/\/(www\.)?instagram\.com\//.test(value);
    if (field === "instagramPostUrl" && value)
      return /^https:\/\/(www\.)?instagram\.com\/([\w.]+\/)?(p|reel)\/[\w-]+\/?$/.test(value);
    if (field === "phoneHref") return /^\+?[\d -]{7,24}$/.test(value);
    if (field === "email") return z.email().safeParse(value).success;
    if (/^(mainImageUrl|listingImageUrl|imageUrl|videoUrl|mobileVideoUrl|gallery|heroLogo)$/.test(field) && value) {
      if (field === "listingImageUrl" && !/\.(?:avif|jpe?g|png|webp)$/i.test(value.split(/[?#]/, 1)[0]))
        return false;
      if (/["'()<>\\\s]/.test(value)) return false;
      if (/^\/(?!\/)/.test(value)) return true;
      try {
        const url = new URL(value);
        return (
          url.protocol === "https:" &&
          [process.env.NEXT_PUBLIC_R2_DOMAIN, "pub-ec3449af645a4c318ca0a84f96ef82c8.r2.dev"].includes(
            url.host,
          )
        );
      } catch {
        return false;
      }
    }
    return true;
  }
  if (Array.isArray(template))
    return (
      Array.isArray(value) &&
      value.length <= 100 &&
      value.every((item) => validatedShape(item, template[0] ?? "", field))
    );
  if (template && typeof template === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const source = value as Values;
    return (
      Object.keys(source).every((k) => Object.hasOwn(template, k)) &&
      Object.entries(template).every(([k, t]) => validatedShape(source[k], t, k))
    );
  }
  return typeof value === typeof template;
}

const categories = new Set([
  "lighting",
  "lasers",
  "video",
  "sfx",
  "staging",
  "power",
  "rigging",
  "audio-dj",
  "atmospherics",
]);
const anonymous = new Set([
  "private-client-timecoded-light-show-peak-crested-butte",
  "fort-collins-video-wall",
]);
function validate(key: string, value: Values, publishing: boolean) {
  const template =
    defaults.get(key)?.published ?? (key.startsWith("project:") ? projectTemplate : rentalTemplate);
  if (Buffer.byteLength(JSON.stringify(value)) > 95000 || !validatedShape(value, template))
    throw new ContentError("Check the content fields, links and media addresses.");
  if (key === "brand" && value.url !== origin)
    throw new ContentError("The primary domain is set by the server.");
  if (/\bbunt\b/i.test(JSON.stringify(value))) throw new ContentError("This project is retired.");
  if (key.startsWith("page:") && Array.isArray(value.featuredRentals)) {
    const selected = value.featuredRentals.filter(Boolean);
    if (value.featuredRentals.length > 3 || new Set(selected).size !== selected.length)
      throw new ContentError("Choose up to three different featured rentals.");
    if (selected.some((slug) => !newItem.test("rental:" + slug)))
      throw new ContentError("Choose equipment from the rental list.");
    if (publishing && selected.length !== value.featuredRentals.length)
      throw new ContentError("Choose equipment or remove the empty rental slots.");
  }
  if (newItem.test(key)) {
    if (value.id !== key.split(":")[1] || value.slug !== value.id)
      throw new ContentError("The saved address cannot change.");
    if (anonymous.has(String(value.slug)) && value.client !== "Private corporate client")
      throw new ContentError("Keep this corporate client anonymous.");
    if (key.startsWith("rental:") && !categories.has(String(value.category)))
      throw new ContentError("Select a rental category.");
    if (
      key.startsWith("project:") &&
      (!(value.services as string[]).every((s) => categories.has(s)) ||
        !["", "concerts-touring", "corporate-events", "festivals"].includes(String(value.eventType)))
    )
      throw new ContentError("Choose a listed service and event type.");
    if (key.startsWith("rental:") && /(?:[$€£]\s*\d|\d\s*(?:usd|dollars)\b)/i.test(JSON.stringify(value)))
      throw new ContentError("Keep rental pricing private.");
  }
  if (!publishing) return;
  if (key === "home") {
    const reel = value.reel as Values;
    if (!reel.alt || !reel.imageUrl)
      throw new ContentError("Add a poster image and a description for the showreel.");
    if (reel.mobileVideoUrl && !reel.videoUrl)
      throw new ContentError("Add the main video loop before publishing a mobile version.");
    if ([reel.videoUrl, reel.mobileVideoUrl].some((url) => url && !isSupportedVideoUrl(url)))
      throw new ContentError("Choose an MP4 or WebM file for the showreel.");
    const featured = (value.featuredProjects as string[]).filter(Boolean);
    if (new Set(featured).size !== featured.length)
      throw new ContentError("Choose different projects for each position.");
    if ((value.featuredProjects as string[]).length > 2)
      throw new ContentError("Choose up to two featured shows.");
  }
  for (const k of ["name", "title", "description", "heroLogo", "cta"]) {
    if (typeof value[k] === "string" && !value[k].trim())
      throw new ContentError("Complete the " + k + " field before publishing.");
  }
}

function localChanges(): Changes {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

function merge(changes: Changes) {
  const all = new Map(defaults);
  for (const [k, s] of Object.entries(changes)) {
    if (!allowed(k)) continue;
    if (!s.published && !s.draft) all.delete(k);
    else all.set(k, withFeaturedRentals(s));
  }
  return [...all.values()];
}

export async function editorSections() {
  if (isLocal()) return merge(localChanges());
  const docs = await getDb().collection("hbContent").get();
  return merge(Object.fromEntries(docs.docs.map((d) => [d.id, d.data() as ContentSection])));
}

function publicOnly(changes: Changes) {
  return merge(changes)
    .filter((s) => s.published)
    .map((s) => ({ ...s, draft: null }));
}

// Each server instance can retain only the latest publication it successfully read.
// An outage must never substitute an older bundled copy for a hidden or changed item.
export function publicationReader(load: () => Promise<Changes>) {
  let previous: ContentSection[] | undefined;
  return async (options?: { requireFresh?: boolean }) => {
    try {
      const published = publicOnly(await load());
      previous = published;
      return published;
    } catch (error) {
      if (options?.requireFresh || !previous) throw error;
      console.error("Using last verified publication. Firestore is unavailable.");
      return previous;
    }
  };
}

const readCurrent = publicationReader(async () => {
  const result = await getDb().collection("hbPublic").doc("current").get();
  return (result.data()?.sections as Changes) ?? {};
});

export async function publishedSections(options?: { requireFresh?: boolean }) {
  if (isLocal()) return publicOnly(localChanges());
  if (
    !process.env.FIREBASE_SERVICE_ACCOUNT_JSON &&
    !process.env.FIREBASE_PROJECT_ID &&
    !process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  )
    return seed;
  return readCurrent(options);
}

export const editInput = z.object({
  action: z.enum(["save", "preview", "publish", "discard"]),
  key: z.string().refine(allowed),
  revision: z.number().int().nonnegative(),
  value: z.record(z.string(), z.unknown()).optional(),
});
type Edit = z.infer<typeof editInput>;
function apply(old: ContentSection | undefined, edit: Edit): ContentSection {
  const { key, revision, action } = edit;
  const current = withFeaturedRentals(old ?? defaults.get(key) ?? itemSection(key, null));
  if (current.revision !== revision)
    throw new ContentError("Another editor changed this page. Refresh before saving.");
  if (action === "preview") return current;
  let draft: Values | null = null;
  if (action === "save") {
    if (!edit.value) throw new ContentError("The draft is missing.");
    draft = edit.value;
    // An editor with an older form open must not reset a saved selection.
    if (key.startsWith("page:") && draft.featuredRentals === undefined) {
      draft = { ...draft, featuredRentals: (current.draft ?? current.published)?.featuredRentals };
    }
    validate(key, draft, false);
  }
  if (action === "publish") {
    if (!current.draft) throw new ContentError("Save your changes first.");
    validate(key, current.draft, true);
  }
  const published = action === "publish" ? current.draft : current.published;
  const label = newItem.test(key) ? itemSection(key, published ?? draft).label : current.label;
  const updatedAt = new Date().toISOString();
  return {
    ...current,
    label,
    published,
    draft,
    revision: revision + 1,
    updatedAt,
    ...(action === "publish" ? { publishedAt: updatedAt } : {}),
  };
}

export async function changeSection(edit: Edit) {
  if (isLocal()) {
    const current = localChanges();
    const next = apply(current[edit.key], edit);
    if (edit.action !== "preview") {
      if (!next.draft && !next.published) delete current[edit.key];
      else current[edit.key] = next;
      mkdirSync(join(/* turbopackIgnore: true */ process.cwd(), ".hotbeam"), {
        recursive: true,
        mode: 0o700,
      });
      const temp = path + "." + randomUUID();
      writeFileSync(temp, JSON.stringify(current), { mode: 0o600 });
      renameSync(temp, path);
    }
    return next;
  }
  const db = getDb();
  return db.runTransaction(async (tx) => {
    const ref = db.collection("hbContent").doc(edit.key);
    const doc = await tx.get(ref);
    const next = apply(doc.data() as ContentSection | undefined, edit);
    if (edit.action === "preview") return next;
    if (!next.draft && !next.published) tx.delete(ref);
    else tx.set(ref, next);
    if (edit.action === "publish") {
      // One published snapshot, atomically changed with this section only.
      // Never copy drafts into the public document.
      tx.set(
        db.collection("hbPublic").doc("current"),
        { sections: { [next.key]: { ...next, draft: null } } },
        { mergeFields: [new FieldPath("sections", next.key)] },
      );
    }
    return next;
  });
}

function sign(text: string) {
  const secret = isLocal() ? "local-preview-session" : process.env.HB_PREVIEW_SECRET;
  if (!secret) throw new ContentError("Set the private preview signing key first.");
  return createHmac("sha256", secret).update(text).digest("base64url");
}
export function createPreview(s: ContentSection) {
  const nonce = randomUUID();
  const payload = Buffer.from(JSON.stringify([s.key, s.revision, Date.now() + 900000, nonce])).toString(
    "base64url",
  );
  return { nonce, ticket: payload + "." + sign(payload) };
}
export async function previewSection(nonce: string, ticket: string) {
  if (!ticket || !nonce) return null;
  const [payload, sig] = ticket.split(".");
  if (
    !sig ||
    sig.length !== 43 ||
    !/^[a-zA-Z0-9_-]+$/.test(sig) ||
    !timingSafeEqual(Buffer.from(sign(payload)), Buffer.from(sig))
  )
    return null;
  const [key, rev, end, expected] = JSON.parse(Buffer.from(payload, "base64url").toString());
  if (nonce !== expected || Date.now() > end || !allowed(key)) return null;
  const s =
    (isLocal()
      ? localChanges()[key]
      : ((await getDb().collection("hbContent").doc(key).get()).data() as ContentSection)) ??
    defaults.get(key);
  if (!s || s.revision !== rev) return null;
  return withFeaturedRentals({ ...s, published: s.draft ?? s.published });
}
