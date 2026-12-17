import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { isLocal, requireEditor } from "@/lib/hb-server";
import { mediaRoot, storeMedia, withMediaCookie } from "@/lib/hb-media";

export const runtime = "nodejs";

const MB = 1024 * 1024;
const invalid = () =>
  Response.json({ error: "Choose a valid JPEG, PNG, WebP, AVIF, MP4 or WebM file." }, { status: 400 });

export async function POST(request: Request) {
  if (!(await requireEditor(request).catch(() => null))) {
    return Response.json({ error: "Unauthorized" }, { status: 403 });
  }
  const file = await request
    .formData()
    .then((form) => form.get("file"))
    .catch(() => null);
  if (
    !(file instanceof File) ||
    !file.size ||
    !/^(image\/(jpeg|png|webp|avif)|video\/(webm|mp4))$/.test(file.type)
  ) {
    return invalid();
  }
  const image = file.type.startsWith("image/");
  const limit = isLocal() ? 80 : image ? 10 : 50;
  if (file.size > limit * MB) {
    return Response.json({ error: `Choose a file up to ${limit} MB.` }, { status: 413 });
  }
  const extension = image ? "webp" : file.type.slice(6);
  const key = randomUUID() + "." + extension;
  let bytes: Buffer;
  try {
    bytes = Buffer.from(await file.arrayBuffer());
    if (image) {
      const source = sharp(bytes, { limitInputPixels: 64_000_000 });
      const metadata = await source.metadata();
      if (!["jpeg", "png", "webp", "heif", "avif"].includes(metadata.format)) return invalid();
      // Honor orientation before re-encoding. Sharp strips EXIF, GPS, XMP and IPTC by default.
      bytes = await source
        .rotate()
        .resize({ width: 2560, withoutEnlargement: true })
        .webp({ quality: 86 })
        .toBuffer();
    } else if (
      extension === "mp4"
        ? bytes.toString("ascii", 4, 8) !== "ftyp"
        : !bytes.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex"))
    ) {
      return invalid();
    }
  } catch {
    return invalid();
  }
  try {
    if (isLocal()) {
      await mkdir(mediaRoot, { recursive: true, mode: 0o700 });
      await writeFile(join(/* turbopackIgnore: true */ mediaRoot, key), bytes, { mode: 0o600, flag: "wx" });
    } else {
      await storeMedia(key, bytes);
    }
  } catch {
    return Response.json({ error: "Unable to store this file in private media." }, { status: 503 });
  }
  return withMediaCookie(
    Response.json({
      url: "/api/media/" + key,
      originalType: file.type,
      originalSize: file.size,
      finalType: image ? "image/webp" : file.type,
      finalSize: bytes.byteLength,
    }),
  );
}
