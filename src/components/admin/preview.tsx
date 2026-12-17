"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Monitor, Search, Smartphone, X } from "lucide-react";
import { useWorkspace } from "./workspace";

type Meta = {
  title: string;
  description: string;
  canonical: string;
  socialTitle: string;
  socialDescription: string;
  image: string;
};

function readMeta(doc: Document): Meta {
  const meta = (name: string) =>
    doc.querySelector<HTMLMetaElement>('meta[name="' + name + '"],meta[property="' + name + '"]')?.content ??
    "";
  return {
    title: doc.title,
    description: meta("description"),
    canonical: doc.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? "",
    socialTitle: meta("og:title"),
    socialDescription: meta("og:description"),
    image: meta("og:image"),
  };
}

function SearchPreview({ metadata }: { metadata: Meta }) {
  const { sections } = useWorkspace();
  const { title, description, canonical, socialTitle, socialDescription, image } = metadata;
  // Public metadata uses absolute URLs. Load site-owned media from the same preview server.
  const origin = sections.find((section) => section.key === "brand")?.published?.url;
  const media =
    typeof origin === "string" && image.startsWith(origin + "/") ? image.slice(origin.length) : image;
  return (
    <div className="hb-preview-cards">
      <h2>Search result</h2>
      <div className="hb-snippet">
        <p className="hb-muted">{canonical || "Missing canonical address"}</p>
        <b>{title || "Missing page title"}</b>
        <p>{description || "Missing search description"}</p>
      </div>
      <h2>Social link</h2>
      <div className="hb-snippet">
        {media ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img alt="Link preview" src={media} referrerPolicy="no-referrer" />
        ) : (
          <p>No sharing image.</p>
        )}
        <b>{socialTitle || "Missing social title"}</b>
        <p>{socialDescription || "Missing social description"}</p>
      </div>
      <p className="hb-muted">
        Examples from this page’s metadata. Search engines and social apps may display other text or crops.
      </p>
    </div>
  );
}

export function Preview({ url, close }: { url: string; close: () => void }) {
  const [view, setView] = useState<"desktop" | "phone" | "search">("desktop");
  const [metadata, setMetadata] = useState<Meta>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const preview = dialog.current!;
    preview.showModal();
    return () => preview.close();
  }, []);

  return (
    <dialog className="hb-preview" ref={dialog} onCancel={close} aria-label="Private draft preview">
      <header>
        <strong>Private preview</strong>
        <button className="hb-inline" aria-pressed={view === "desktop"} onClick={() => setView("desktop")}>
          <Monitor size={18} /> Desktop
        </button>
        <button className="hb-inline" aria-pressed={view === "phone"} onClick={() => setView("phone")}>
          <Smartphone size={18} /> Phone
        </button>
        <button className="hb-inline" aria-pressed={view === "search"} onClick={() => setView("search")}>
          <Search size={18} /> Search &amp; social
        </button>
        <a
          href={url}
          className="hb-inline"
          target="_blank"
          rel="noopener"
          aria-label="Open preview in a new tab"
        >
          <ArrowUpRight size={20} />
        </a>
        <button onClick={close} aria-label="Close preview">
          <X size={22} />
        </button>
      </header>
      <iframe
        title="Website preview"
        src={url}
        data-phone={view === "phone"}
        hidden={view === "search"}
        onLoad={(event) => {
          const doc = event.currentTarget.contentDocument;
          if (doc) setMetadata(readMeta(doc));
        }}
      />
      {view === "search" &&
        (metadata ? <SearchPreview metadata={metadata} /> : <p role="status">Reading preview…</p>)}
    </dialog>
  );
}
