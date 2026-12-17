"use client";

import { useId, useState } from "react";
import { Upload } from "lucide-react";
import { isSupportedVideoUrl } from "@/lib/media-url";
import { useWorkspace, errorMessage } from "./workspace";

const MB = 1024 * 1024;

// Leave room for multipart headers under the hosting limit. Sharp still validates
// and strips metadata from every upload before the image reaches private storage.
async function prepareImage(file: File) {
  if (file.size <= 4 * MB) return file;
  if (file.size > 10 * MB) throw new Error("Choose an image up to 10 MB.");
  const failure = new Error("Unable to resize this image. Export a JPEG, PNG or WebP under 4 MB and try again.");
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || typeof createImageBitmap !== "function") throw failure;
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw failure;
  const canvas = document.createElement("canvas");
  try {
    const context = canvas.getContext("2d");
    if (!context) throw failure;
    for (const edge of [2560, 1920, 1280, 960]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.95));
      if (blob?.size && blob.size <= 4 * MB) {
        return new File([blob], "upload." + blob.type.slice(6), { type: blob.type });
      }
    }
    throw failure;
  } finally {
    image.close();
    canvas.width = canvas.height = 0;
  }
}

export function MediaField({
  title,
  value,
  change,
  mode,
  uploading,
}: {
  title: string;
  value: string;
  change: (next: string) => void;
  mode: "video" | "image" | "gallery";
  uploading: (pending: boolean) => void;
}) {
  const id = useId();
  const [error, setError] = useState("");
  const { local, request } = useWorkspace();
  async function upload(file: File) {
    uploading(true);
    setError("");
    try {
      if (file.type.startsWith("video/") && !local) {
        if (file.size > 50 * MB) throw new Error("Choose a video up to 50 MB.");
        const signed = await request<{ uploadUrl: string; publicUrl: string }>("/api/upload/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: file.name, contentType: file.type, folder: "website" }),
        });
        const result = await fetch(signed.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!result.ok) throw new Error("Video upload failed.");
        change(signed.publicUrl);
      } else {
        const body = new FormData();
        body.append("file", local ? file : await prepareImage(file));
        const result = await request<{ url: string }>("/api/admin/media", { method: "POST", body });
        change(result.url);
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      uploading(false);
    }
  }

  const video = mode === "video" || (mode === "gallery" && isSupportedVideoUrl(value));
  const accept =
    mode === "video"
      ? "video/mp4,video/webm"
      : "image/jpeg,image/webp,image/png,image/avif" + (mode === "gallery" ? ",video/mp4,video/webm" : "");
  const valid = /^\/(?![\\/])|^https:\/\//i.test(value);
  return (
    <div className="hb-field hb-media">
      <label htmlFor={id}>{title}</label>
      {valid &&
        (video ? (
          <video controls preload="metadata" src={value} aria-label={title} />
        ) : (
          // An editor can paste a new media URL before the asset is published.
          // eslint-disable-next-line @next/next/no-img-element
          <img alt={title + " preview"} referrerPolicy="no-referrer" src={value} loading="lazy" />
        ))}
      <div className="hb-actions">
        <input
          type="text"
          id={id}
          value={value}
          placeholder={video ? "Video URL" : "Image URL"}
          onChange={(e) => change(e.target.value)}
        />
        <label className="hb-button hb-upload">
          <Upload size={15} /> Upload
          <input
            type="file"
            aria-label={"Upload " + title}
            accept={accept}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
        </label>
      </div>
      {error && (
        <p className="hb-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
