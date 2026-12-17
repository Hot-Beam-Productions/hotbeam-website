"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronRight, Plus, Search } from "lucide-react";
import type { ContentSection } from "@/lib/content-types";
import { useWorkspace } from "./workspace";
import { ContentEditor } from "./editor";
import { Inquiries } from "./inquiries";
import { Dashboard } from "./dashboard";
import { Resources } from "./resources";

const groups = ["Website", "Production", "Projects", "Equipment", "Settings"];
const listings = {
  portfolio: { title: "Projects", prefix: "project:", action: "New project" },
  rentals: { title: "Equipment", prefix: "rental:", action: "New rental" },
};

export function editorPath(key: string) {
  if (key.startsWith("project:")) return "/admin/portfolio/" + key.slice(8);
  if (key.startsWith("rental:")) return "/admin/rentals/" + key.slice(7);
  return "/admin/edit/" + encodeURIComponent(key);
}

function entryState({ draft, published }: ContentSection) {
  if (draft) return "Draft";
  return published?.hidden ? "Hidden" : "Published";
}

function entryTitle(section: ContentSection) {
  const value = section.draft || section.published;
  if (section.key.startsWith("project:") || section.key.startsWith("rental:")) {
    return String(value?.title || value?.name || section.label);
  }
  return section.label;
}

function SectionIndex({ collection }: { collection?: keyof typeof listings }) {
  const { sections } = useWorkspace();
  const list = collection && listings[collection];
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const entries = useMemo(
    () =>
      sections.filter(({ key }) => (list ? key.startsWith(list.prefix) : !/^(project|rental):/.test(key))),
    [list, sections],
  );
  const matching = entries.filter(
    (section) =>
      (filter === "All" || filter === entryState(section)) &&
      [entryTitle(section), section.label, section.path, section.group]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  // Keep the same event order as the public navigation.
  const markets = ["page:concerts-touring", "page:corporate-events", "page:festivals"];
  const eventOrder = (key: string) => (markets.includes(key) ? markets.indexOf(key) : markets.length);
  matching.sort((a, b) => eventOrder(a.key) - eventOrder(b.key));
  const byGroup = Array.from(new Set(matching.map((s) => s.group))).sort(
    (a, b) => groups.indexOf(a) - groups.indexOf(b),
  );

  return (
    <>
      <div className="hb-topline">
        <h1>{list ? list.title : "Website pages"}</h1>
        {list && (
          <Link className="hb-button primary" href={"/admin/" + collection + "/new"}>
            <Plus size={18} />
            {list.action}
          </Link>
        )}
      </div>
      <div className="hb-tools">
        <label className="hb-search">
          <Search size={17} />
          <input
            type="search"
            aria-label="Search"
            placeholder={"Search " + (list ? list.title.toLowerCase() : "pages")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {["All", "Draft", "Published", ...(list ? ["Hidden"] : [])].map((state) => (
            <option key={state} value={state}>
              {state === "All" ? "All statuses" : state}
            </option>
          ))}
        </select>
      </div>
      {byGroup.map((group) => (
        <section key={group} className="hb-block">
          <div className="hb-labels hb-page-grid">
            <h2>{group}</h2>
            <span>Location</span>
            <span>Status</span>
          </div>
          {matching
            .filter((s) => s.group === group)
            .map((section) => (
              <Link className="hb-row hb-page-grid" key={section.key} href={editorPath(section.key)}>
                <strong>{entryTitle(section)}</strong>
                <span className="hb-muted">{section.path}</span>
                <span className="hb-status" data-state={entryState(section)}>
                  {entryState(section)}
                </span>
                <ChevronRight size={18} />
              </Link>
            ))}
        </section>
      ))}
      {!matching.length && <p className="hb-empty">No matching entries.</p>}
    </>
  );
}

export function AdminScreen({ route }: { route: string[] }) {
  const { editor, sections } = useWorkspace();
  const [area, id] = route;
  if (area === "resources") return <Resources />;
  if (area === "inquiries" || area === "reports") {
    if (!editor.canReadInquiries) return <p className="hb-empty">You don’t have access to inquiry data.</p>;
    return <Inquiries key={area} reports={area === "reports"} />;
  }
  if (!area || area === "login") return editor.canReadInquiries ? <Dashboard /> : <SectionIndex />;
  if (area === "pages") return <SectionIndex />;
  const collection = area === "portfolio" || (area === "rentals" && id !== "settings") ? area : undefined;
  if (collection && !id) return <SectionIndex key={area} collection={collection} />;
  const key = collection ? listings[collection].prefix + id : area === "edit" ? id : area;
  const section = sections.find((s) => s.key === key);
  if (!section && !(collection && id === "new")) {
    return (
      <div className="hb-empty">
        <p>This page does not exist.</p>
        <Link href="/admin">Return to admin</Link>
      </div>
    );
  }
  return <ContentEditor key={key} initial={section} collection={collection} />;
}
