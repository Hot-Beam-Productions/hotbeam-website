"use client";

import { useId } from "react";
import { ArrowUp, ArrowDown, Trash2, Plus } from "lucide-react";
import { useWorkspace } from "./workspace";
import { MediaField } from "./media-field";

export type Fields = Record<string, unknown>;
type Props = {
  value: Fields;
  setValue: (next: Fields) => void;
  sectionKey: string;
  uploading: (pending: boolean) => void;
  previewListing?: () => void;
};
const categories: Record<string, string> = {
  lighting: "Lighting",
  lasers: "Lasers",
  video: "Video",
  sfx: "Special effects",
  atmospherics: "Atmospherics",
  "audio-dj": "Audio / DJ",
  rigging: "Rigging",
  staging: "Staging",
  power: "Power",
};
const eventTypes = {
  "": "General production",
  "concerts-touring": "Concerts & Touring",
  "corporate-events": "Corporate Events",
  festivals: "Festivals",
};
const names: Record<string, string> = {
  featured: "Show this project on Our Work",
  hidden: "Hide from the public website",
  order: "Display order",
  cta: "Button text",
  mainImageUrl: "Project photo",
  listingImageUrl: "Our Work thumbnail",
  imageUrl: "Image",
  photoCredit: "Photographer credit",
  instagramPostUrl: "Instagram post or reel link (optional)",
  referencePhoto: "Example photo only (exclude from search and social images)",
  founder: "List under founders",
  laserSafetyOfficer: "Laser Safety Officer (LSO)",
  stats: "Company figures",
  showStats: "Display company figures on the About page",
  figure: "Number",
  principles: "Company highlights",
  alt: "Image description for screen readers",
  eventDate: "Event date (internal only, optional)",
  date: "Document date (internal only, optional)",
  seoTitle: "Search title",
  seoDescription: "Search description",
  valueProposition: "Company description for search (leave blank to use the homepage introduction)",
  videoUrl: "Video (optional)",
  mobileVideoUrl: "Mobile video loop (optional)",
  videoPoster: "Video still",
  reel: "Homepage showreel",
  specs: "Specifications",
  featuredProjects: "Featured projects",
  featuredRentals: "Featured rentals",
  linkLabel: "Project note or alternate link text (optional)",
  longDescription: "Full project story",
  partner: "Partner credit",
  href: "Link destination",
  client: "Public client credit",
  phoneHref: "Phone link",
  phoneDisplay: "Public phone number",
  frequentlyRentedTogether: "Related equipment",
  url: "Website address",
  instagramUrl: "Instagram address",
  heroLogo: "Company logo",
};
const hiddenFields = new Set(["id", "slug", "updatedAt", "value"]);
const media = new Set([
  "mainImageUrl",
  "listingImageUrl",
  "imageUrl",
  "heroLogo",
  "videoPoster",
  "heroVideo",
  "videoUrl",
  "mobileVideoUrl",
  "gallery",
]);
const mediaKeys = new Set([...media, "referencePhoto", "reel", "photoCredit", "instagramPostUrl", "alt"]);
const repeatable = new Set(["specs", "story", "gallery", "team", "frequentlyRentedTogether", "featuredRentals"]);
const rentalPickers = new Set(["featuredEquipment", "frequentlyRentedTogether", "featuredRentals"]);
const privateProjects = new Set([
  "project:private-client-timecoded-light-show-peak-crested-butte",
  "project:fort-collins-video-wall",
]);
const isMap = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
function label(key: string) {
  return names[key] || key[0].toUpperCase() + key.slice(1).replace(/[A-Z]/g, (c) => " " + c.toLowerCase());
}
function groupFor(key: string) {
  if (key === "showStats") return label("stats");
  if (["hidden", "featured", "order"].includes(key)) return "Visibility";
  if (key.startsWith("seo")) return "Search preview";
  if (mediaKeys.has(key)) return "Photography & video";
  if (key.startsWith("credit") || key === "featuredProjects") return "Project links";
  if (
    [
      "sections",
      "team",
      "stats",
      "principles",
      "specs",
      "frequentlyRentedTogether",
      "featuredRentals",
      "links",
      "categories",
    ].includes(key)
  )
    return label(key);
  if (key.startsWith("rental") || key.startsWith("services")) return "Services & rentals";
  return "Content";
}

type FieldProps = {
  field: string;
  value: unknown;
  change: (next: unknown) => void;
  uploading: Props["uploading"];
  sectionKey: string;
  index?: number;
  selected?: unknown[];
};

function Picker({ value, change, field, index, sectionKey, selected }: FieldProps) {
  const { sections } = useWorkspace();
  const prefix = rentalPickers.has(field) ? "rental:" : "project:";
  const items = sections
    .filter((section) => section.key.startsWith(prefix) && section.key !== sectionKey)
    .map((section) => ({
      id: String(section.published?.slug || section.draft?.slug),
      name: String(section.published?.name || section.published?.title || section.label),
      listed: section.published && !section.published.hidden,
    }))
    .filter((item) => item.listed || item.id === value);
  const title =
    (field === "featuredEquipment" ? "Featured equipment" : prefix === "rental:" ? "Equipment" : "Project") +
    (index === undefined ? "" : " " + (index + 1));
  return (
    <label className="hb-field">
      {title}
      <select value={String(value)} onChange={(e) => change(e.target.value)}>
        <option value="">Choose {prefix === "rental:" ? "equipment" : "a project"}</option>
        {!items.some((item) => item.id === value) && !!value && (
          <option value={String(value)}>{String(value)} (unavailable)</option>
        )}
        {items.map((item) => (
          <option key={item.id} value={item.id} disabled={item.id !== value && selected?.includes(item.id)}>
            {item.name}
            {item.listed ? "" : " (unavailable)"}
          </option>
        ))}
      </select>
    </label>
  );
}

function Repeating({ items, ...props }: FieldProps & { items: unknown[] }) {
  const { field, change } = props;
  const movable = repeatable.has(field);
  const controls = movable || field === "featuredProjects";
  const featuredRentals = field === "featuredRentals";
  function move(index: number, direction: number) {
    const next = [...items];
    next.splice(index + direction, 0, ...next.splice(index, 1));
    change(next);
  }
  return (
    <div className="hb-group">
      {["gallery", "featuredProjects"].includes(field) && <h3>{label(field)}</h3>}
      {featuredRentals && (
        <p className="hb-muted">
          Choose up to three rentals in display order. Remove all items to hide this section.
        </p>
      )}
      {items.map((item, index) => (
        <div key={index} className="hb-part">
          {isMap(item) ? (
            <details open={index === 0}>
              <summary>
                {String(item.title || item.label || item.name || label(field) + " " + (index + 1))}
              </summary>
              <div className="hb-group">
                {Object.entries(item).map(([sub, child]) =>
                  hiddenFields.has(sub) ? null : (
                    <Field
                      {...props}
                      key={sub}
                      field={sub}
                      value={child}
                      change={(next) => {
                        const record = { ...item, [sub]: next };
                        if (sub === "project" && item.href === "/work/" + item.project) {
                          record.href = "/work/" + next;
                        }
                        change(items.map((other, i) => (i === index ? record : other)));
                      }}
                    />
                  ),
                )}
              </div>
            </details>
          ) : (
            <Field
              {...props}
              value={item}
              index={index}
              selected={featuredRentals ? items : undefined}
              change={(next) => change(items.map((other, i) => (i === index ? next : other)))}
            />
          )}
          {controls && (
            <div className="hb-actions hb-reorder">
              <button type="button" onClick={() => move(index, -1)} disabled={!index} aria-label="Move up">
                <ArrowUp size={16} />
              </button>
              <button
                type="button"
                onClick={() => move(index, 1)}
                disabled={index === items.length - 1}
                aria-label="Move down"
              >
                <ArrowDown size={16} />
              </button>
              {movable && (
                <button
                  type="button"
                  aria-label="Remove item"
                  onClick={() => change(items.filter((_, i) => i !== index))}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      {movable && (!featuredRentals || items.length < 3) && (
        <button
          type="button"
          className="hb-button"
          onClick={() =>
            change([
              ...items,
              field === "team"
                ? {
                    name: "",
                    role: "",
                    description: "",
                    founder: false,
                    laserSafetyOfficer: false,
                  }
                : "",
            ])
          }
        >
          <Plus size={16} /> Add{" "}
          {field === "team"
            ? "person"
            : field === "gallery"
              ? "photo or video"
              : field === "specs"
                ? "specification"
                : field === "story"
                  ? "paragraph"
                  : "equipment"}
        </button>
      )}
    </div>
  );
}

function Field(props: FieldProps) {
  const { field, value, change, index, uploading, sectionKey } = props;
  const id = useId();
  const title = label(field) + (index === undefined ? "" : " " + (index + 1));
  if (field === "client" && privateProjects.has(sectionKey)) return null;
  if (Array.isArray(value)) {
    if (field === "services" && sectionKey.startsWith("project:")) {
      return (
        <fieldset>
          <legend>Services provided</legend>
          <div className="hb-checks">
            {Object.entries(categories).map(([key, name]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={value.includes(key)}
                  onChange={(e) =>
                    change(e.target.checked ? [...value, key] : value.filter((v) => v !== key))
                  }
                />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    return <Repeating {...props} items={value} />;
  }
  if (isMap(value)) {
    const reel = field === "reel" && sectionKey === "home";
    const fields = reel ? { ...value, mobileVideoUrl: value.mobileVideoUrl ?? "" } : value;
    return (
      <fieldset className="hb-group">
        <legend>{title}</legend>
        {reel && (
          <p className="hb-muted">
            Set the main loop first. Changing it clears the mobile version. Leave the mobile field blank to
            use the main loop on all screens.
          </p>
        )}
        {Object.entries(fields).map(([key, item]) =>
          hiddenFields.has(key) ? null : (
            <Field
              {...props}
              key={key}
              field={key}
              value={item}
              change={(next) => {
                const updated = { ...fields, [key]: next };
                if (reel && key === "videoUrl" && next !== item) updated.mobileVideoUrl = "";
                change(updated);
              }}
            />
          ),
        )}
      </fieldset>
    );
  }
  if (["project", "featuredProjects"].includes(field) || rentalPickers.has(field)) {
    return <Picker {...props} />;
  }
  if (typeof value === "boolean") {
    return (
      <label className="hb-inline">
        <input type="checkbox" checked={value} onChange={(e) => change(e.target.checked)} /> {title}
      </label>
    );
  }
  if (typeof value === "number") {
    return (
      <label className="hb-field">
        {title}
        <input type="number" value={value} min="0" onChange={(e) => change(Number(e.target.value))} />
      </label>
    );
  }
  const text = String(value ?? "");
  if (field === "url" && sectionKey === "brand") {
    return (
      <label className="hb-field">
        {title}
        <input value={text} readOnly />
      </label>
    );
  }
  if (media.has(field)) {
    return (
      <MediaField
        title={
          sectionKey === "home" && field === "imageUrl"
            ? "Poster image"
            : sectionKey === "home" && field === "videoUrl"
              ? "Silent video loop (optional)"
              : title
        }
        value={text}
        change={change}
        uploading={uploading}
        mode={
          field === "gallery"
            ? "gallery"
            : ["heroVideo", "videoUrl", "mobileVideoUrl"].includes(field)
              ? "video"
              : "image"
        }
      />
    );
  }
  if (field === "category" || field === "eventType") {
    return (
      <label className="hb-field">
        {title}
        <select value={text} onChange={(e) => change(e.target.value)}>
          {Object.entries(field === "category" ? categories : eventTypes).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const long = /description|help|message|text|story|body|paragraph|note/i.test(field);
  return (
    <div className="hb-field">
      <label htmlFor={id}>{title}</label>
      {long ? (
        <textarea
          id={id}
          value={text}
          rows={field === "longDescription" ? 7 : 3}
          onChange={(e) => change(e.target.value)}
        />
      ) : (
        <input
          id={id}
          type={field === "eventDate" ? "date" : "text"}
          value={text}
          onChange={(e) => {
            const next = e.target.value;
            change(field === "instagramPostUrl" ? next.trim().split(/[?#]/)[0] : next);
          }}
        />
      )}
      {field === "client" && (
        <small>Only use a client name with permission. Leave blank for anonymous work.</small>
      )}
    </div>
  );
}

export function ContentFields({ value: saved, setValue, sectionKey, uploading, previewListing }: Props) {
  const value = { ...saved };
  if (sectionKey === "about") value.showStats ??= false;
  if (sectionKey.startsWith("project:")) {
    value.instagramPostUrl ??= "";
    value.listingImageUrl ??= "";
  }
  const blocks = new Map<string, string[]>();
  for (const key of Object.keys(value)) {
    if (hiddenFields.has(key)) continue;
    const group = groupFor(key);
    blocks.set(group, [...(blocks.get(group) ?? []), key]);
  }
  const groups = Array.from(blocks);
  return (
    <div className="hb-columns">
      <aside>
        <nav aria-label="Jump to fields">
          {groups.map(([name], index) => (
            <a key={name} href={"#group-" + index}>
              {name}
            </a>
          ))}
        </nav>
      </aside>
      <div>
        {privateProjects.has(sectionKey) && (
          <p className="hb-notice">Keep this client anonymous. Check names, logos, audio and file details.</p>
        )}
        {groups.map(([name, keys], index) => (
          <section key={name} id={"group-" + index} className="hb-section">
            <h2>{name}</h2>
            {name === "Photography & video" && (
              <p className="hb-muted">
                Upload media you have permission to use. Check the picture, soundtrack and credits before
                publishing.
              </p>
            )}
            {keys.includes("listingImageUrl") && (
              <div className="hb-actions">
                <p className="hb-muted">
                  Our Work uses a 16:9 thumbnail for featured projects. Leave it blank to use the first project photo.
                </p>
                {previewListing && (
                  <button type="button" className="hb-button" onClick={previewListing}>
                    Preview Our Work
                  </button>
                )}
              </div>
            )}
            {name === "Search preview" && (
              <div className="hb-snippet">
                <b>
                  {String(
                    value.seoTitle || value.title || (value.name && value.name + " Rental") || "Page title",
                  )}
                  {" | Hot Beam Productions"}
                </b>
                <p>{String(value.seoDescription || value.description || "")}</p>
                <small>Search engines may show a different title or excerpt for each search.</small>
              </div>
            )}
            {keys.map((key) => (
              <Field
                key={key}
                sectionKey={sectionKey}
                field={key}
                value={value[key]}
                uploading={uploading}
                change={(next) => setValue({ ...value, [key]: next })}
              />
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
