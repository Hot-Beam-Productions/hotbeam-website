import { open } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { NextRequest } from "next/server";
import { publishedSections } from "@/lib/content-store";
import { isLocal } from "@/lib/hb-server";
import {
  hasMediaAccess,
  mediaCookie,
  mediaKey,
  mediaReadUrl,
  mediaRoot,
  referencesMedia,
} from "@/lib/hb-media";

export const runtime = "nodejs";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  Vary: "Cookie, Range",
};
const missing = () => new Response(null, { status: 404, headers });

async function localFile(request: Request, key: string) {
  const file = await open(join(/* turbopackIgnore: true */ mediaRoot, key), "r").catch(() => null);
  if (!file) return missing();
  let streaming = false;
  try {
    const { size } = await file.stat();
    const range = request.method === "GET" ? request.headers.get("range") : null;
    let start = 0;
    let end = size - 1;
    const result = new Headers(headers);
    result.set("Content-Type", key.endsWith(".webp") ? "image/webp" : "video/" + key.split(".")[1]);
    result.set("Accept-Ranges", "bytes");
    if (range) {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      const invalid = () => {
        result.set("Content-Range", "bytes */" + size);
        return new Response(null, { status: 416, headers: result });
      };
      if (!match || (!match[1] && !match[2])) return invalid();
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
      if (start > end) return invalid();
      result.set("Content-Range", `bytes ${start}-${end}/${size}`);
    }
    result.set("Content-Length", String(end - start + 1));
    if (request.method === "HEAD" || !size) return new Response(null, { headers: result });
    const body = Readable.toWeb(file.createReadStream({ start, end })) as ReadableStream<Uint8Array>;
    streaming = true;
    return new Response(body, { status: range ? 206 : 200, headers: result });
  } finally {
    if (!streaming) await file.close();
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!mediaKey.test(key)) return missing();
  try {
    if (!hasMediaAccess(request.cookies.get(mediaCookie)?.value)) {
      const sections = await publishedSections({ requireFresh: true });
      if (!sections.some((section) => referencesMedia(section.published, "/api/media/" + key)))
        return missing();
    }
    if (isLocal()) return await localFile(request, key);
    // R2 serves the bytes and handles browser Range requests directly.
    const location = await mediaReadUrl(key, request.method === "HEAD");
    return new Response(null, { status: 307, headers: { ...headers, Location: location } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

export const HEAD = GET;
