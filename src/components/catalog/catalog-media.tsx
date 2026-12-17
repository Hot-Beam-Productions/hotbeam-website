"use client";

import { useState } from "react";
import { CmsImage } from "@/components/cms-image";
import { isSupportedVideoUrl, stripMediaUrlDecorators } from "@/lib/media-url";
import { usableMedia } from "./entries";
import styles from "./catalog.module.css";

interface MediaProps {
  src: string;
  kind: "thumb" | "product" | "featured" | "show";
  alt: string;
  priority?: boolean;
}

const sizes = {
  thumb: "96px",
  product: "(max-width: 720px) 90vw, 36vw",
  featured: "(max-width: 720px) 90vw, 41vw",
  show: "(max-width: 1500px) 90vw, 1380px",
};

// Missing media should never leave an empty frame in the catalog or work archive.
export function CatalogMedia({ src, alt, kind, priority = false }: MediaProps) {
  const [failed, setFailed] = useState("");
  if (!usableMedia(src) || failed === src) return null;
  // Uploaded assets require editor cookies. Bundled photography is already optimized.
  const direct = src.startsWith("/api/") || src.startsWith("/equipment/") || src.startsWith("/shows/");
  const isVideo = isSupportedVideoUrl(src);
  if (isVideo && (kind === "featured" || kind === "thumb")) return null;
  // Keep fill images contained even while a route's stylesheet is loading.
  const objectFit = kind === "thumb" || kind === "product" ? "contain" : "cover";
  return (
    <div className={styles[kind]} style={{ position: "relative" }}>
      {isVideo ? (
        <video
          controls
          playsInline
          aria-label={alt}
          preload="metadata"
          src={stripMediaUrlDecorators(src)}
          onError={() => setFailed(src)}
        />
      ) : (
        <CmsImage
          fill
          style={{ objectFit }}
          sizes={sizes[kind]}
          priority={priority}
          src={src}
          alt={alt}
          onError={() => setFailed(src)}
          unoptimized={direct}
        />
      )}
    </div>
  );
}
