import { randomUUID } from "node:crypto";
import { isLocal, requireEditor } from "@/lib/hb-server";
import { videoUploadUrl, withMediaCookie } from "@/lib/hb-media";

export const runtime = "nodejs";

async function presign(request: Request) {
  if (!(await requireEditor(request).catch(() => null))) {
    return Response.json({ error: "Unauthorized" }, { status: 403 });
  }
  if (isLocal()) return Response.json({ error: "Use local media upload." }, { status: 400 });
  const payload =
    request.method === "GET"
      ? Object.fromEntries(new URL(request.url).searchParams)
      : await request.json().catch(() => null);
  const type = payload?.contentType;
  if (
    typeof payload?.fileName !== "string" ||
    !payload.fileName.trim() ||
    (type !== "video/mp4" && type !== "video/webm")
  ) {
    return Response.json({ error: "Choose an MP4 or WebM video." }, { status: 400 });
  }
  // Neither the user's filename nor their requested folder determines the object key.
  const key = randomUUID() + "." + type.slice(6);
  try {
    const uploadUrl = await videoUploadUrl(key);
    return withMediaCookie(Response.json({ uploadUrl, publicUrl: "/api/media/" + key }));
  } catch {
    return Response.json({ error: "Private video storage is unavailable." }, { status: 503 });
  }
}

export const GET = presign;
export const POST = presign;
