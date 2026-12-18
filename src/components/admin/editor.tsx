"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { projectTemplate, rentalTemplate, type ContentSection } from "@/lib/content-types";
import { useWorkspace, errorMessage } from "./workspace";
import { useUnsavedWarning } from "./use-unsaved-warning";
import { Preview } from "./preview";
import { ContentFields, type Fields } from "./fields";

type Action = "save" | "preview" | "publish" | "discard";
type Collection = "rentals" | "portfolio";
type Result = { section: ContentSection; previewUrl?: string };

function template(collection?: Collection): Fields {
  if (collection === "rentals") return rentalTemplate;
  if (collection === "portfolio") return projectTemplate;
  return {};
}

function address(value: Fields) {
  return String(value.name || value.title || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 90)
    .replace(/^-+|-+$/g, "");
}

export function ContentEditor({
  initial,
  collection,
}: {
  initial?: ContentSection;
  collection?: Collection;
}) {
  const { request, update, sections, local } = useWorkspace();
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState<Fields>(() => ({
    ...template(collection),
    ...(initial?.draft || initial?.published),
  }));
  const [busy, setBusy] = useState<Action | "upload" | "check" | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<ContentSection>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState("");
  const original = { ...template(collection), ...(saved?.draft || saved?.published) };
  const changed = JSON.stringify(value) !== JSON.stringify(original);
  const pending = changed || !!busy;
  useUnsavedWarning(pending);

  const home = collection ? "/admin/" + collection : "/admin/pages";
  const folder = collection === "rentals" ? "Equipment" : collection ? "Projects" : "Pages";
  const title = saved?.label || (collection === "rentals" ? "New rental" : "New project");
  const url = saved?.path || (collection === "rentals" ? "/rentals/" : "/work/") + address(value);
  const base = collection === "rentals" ? "rental:" : "project:";

  async function confirmPublication(section: ContentSection) {
    setBusy("check");
    setNotice("Checking the published page…");
    setError("");
    setUnconfirmed(section);
    try {
      const response = await fetch(section.path, { cache: "no-store" });
      const hidden = section.published?.hidden;
      const verified = hidden
        ? response.status === 404
        : response.ok && !!section.publishedAt && (await response.text()).includes(section.publishedAt);
      if (!verified) throw new Error("Release not visible yet.");
      setUnconfirmed(undefined);
      setNotice(local ? "Published to local preview." : hidden ? "Hidden from the site." : "Published.");
    } catch {
      setNotice("");
      setError("Your change was saved. We couldn’t confirm it on the public page.");
    } finally {
      setBusy(null);
    }
  }

  async function act(action: Action, previewListing = false) {
    if (busy) return;
    if (action === "discard" && !window.confirm("Discard this draft and any unsaved edits?")) return;
    if (action === "publish") {
      const subject = value.hidden ? "Hide " + title : "Publish changes to " + title;
      if (!window.confirm(subject + (local ? " in the local preview?" : " on the public website?"))) return;
    }
    setError("");
    setNotice("");
    setBusy(action);
    try {
      let current = saved;
      const slug = current ? "" : address(value);
      const key = current?.key || base + slug;
      if (!current && !slug) throw new Error("Enter a title or model name first.");
      if (!current && ["new", "settings"].includes(slug)) throw new Error("Choose a more specific title.");
      if (!current && sections.some((item) => item.key === key)) {
        throw new Error("This address already exists. Give the entry a distinct name.");
      }
      function send(operation: Action, fields?: Fields) {
        return request<Result>("/api/admin/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key, revision: current?.revision ?? 0, action: operation, value: fields }),
        });
      }
      function sync(section: ContentSection) {
        // A refresh after creating a draft should reopen it, not another blank form.
        if (!current && collection && window.location.pathname === home + "/new") {
          window.history.replaceState(null, "", home + "/" + slug);
        }
        update(section);
        setUnconfirmed(undefined);
        setSaved(section);
        setValue({ ...template(collection), ...(section.draft || section.published) });
        current = section;
      }

      // Remember the server revision even if the following preview or publish fails.
      if (action !== "discard" && (changed || !current)) {
        const next = await send("save", current ? value : { ...value, slug, id: slug });
        sync(next.section);
      }
      if (action === "save") {
        setNotice("Draft saved.");
      } else if (action === "preview") {
        const result = await send("preview");
        if (!result.previewUrl) throw new Error("Could not open the preview. Your draft is saved.");
        const url = new URL(result.previewUrl, window.location.origin);
        setPreview(previewListing ? "/work" + url.search : result.previewUrl);
        if (current?.draft) setNotice("Draft saved.");
      } else {
        const result = await send(action);
        if (action === "discard" && !saved?.published) {
          update({ ...saved!, published: null, draft: null });
          router.replace(home);
          return;
        }
        sync(result.section);
        if (action === "discard") setNotice("Draft discarded.");
        else await confirmPublication(result.section);
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="hb-editor">
      <Link className="hb-inline hb-back" href={home}>
        <ArrowLeft size={16} /> {folder}
      </Link>
      <h1>{title}</h1>
      <p className="hb-muted hb-url">{url}</p>
      <div className="hb-bar">
        <div className="hb-actions">
          <button className="hb-button" disabled={!!busy || !changed} onClick={() => act("save")}>
            {busy === "save" ? "Saving…" : "Save draft"}
          </button>
          <button className="hb-button" onClick={() => act("preview")} disabled={!!busy}>
            {busy === "preview" ? "Opening…" : "Preview"}
          </button>
          {unconfirmed && !changed && (
            <button className="hb-button" disabled={!!busy} onClick={() => confirmPublication(unconfirmed)}>
              Recheck
            </button>
          )}
          {(!unconfirmed || changed) && (
            <button
              className="hb-button primary"
              disabled={!!busy || (!saved?.draft && !changed)}
              onClick={() => act("publish")}
            >
              {busy === "publish" ? "Publishing…" : "Publish"}
            </button>
          )}
        </div>
        {error ? (
          <p role="alert" className="hb-error">
            {error}
          </p>
        ) : (
          <p role="status" className="hb-muted">
            {busy === "upload"
              ? "Uploading…"
              : notice ||
                (changed
                  ? "Unsaved changes"
                  : saved?.draft
                    ? "Private draft"
                    : !saved
                      ? "New entry"
                      : saved.published?.hidden
                        ? "Hidden"
                        : "Published")}
          </p>
        )}
      </div>
      <fieldset disabled={!!busy}>
        <ContentFields
          value={value}
          setValue={(next) => {
            setNotice("");
            setError("");
            setValue(next);
          }}
          sectionKey={saved?.key || base + "new"}
          previewListing={
            collection === "portfolio" && value.featured ? () => act("preview", true) : undefined
          }
          uploading={(uploading) => setBusy(uploading ? "upload" : null)}
        />
      </fieldset>
      {saved?.draft && (
        <button className="hb-button danger" disabled={!!busy} onClick={() => act("discard")}>
          Discard draft
        </button>
      )}
      {preview && <Preview url={preview} close={() => setPreview("")} />}
    </article>
  );
}
