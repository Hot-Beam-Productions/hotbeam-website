import { withMediaCookie } from "@/lib/hb-media";
import { NextResponse } from "next/server";
import { isLocal, requireEditor } from "@/lib/hb-server";
import { changeSection, ContentError, createPreview, editInput, editorSections } from "@/lib/content-store";

export async function GET(request: Request) {
  const editor = await requireEditor(request).catch(() => null);
  if (!editor)
    return Response.json({ error: "Sign in with your verified Hot Beam account." }, { status: 403 });
  const sections = await editorSections();
  return withMediaCookie(Response.json({ editor, sections, local: isLocal() }));
}

export async function POST(request: Request) {
  if (!(await requireEditor(request).catch(() => null)))
    return Response.json({ error: "Unauthorized" }, { status: 403 });
  const parsed = editInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Check the page and revision." }, { status: 400 });
  try {
    const section = await changeSection(parsed.data);
    if (parsed.data.action === "preview") {
      const { nonce, ticket } = createPreview(section);
      const result = NextResponse.json({ previewUrl: section.path + "?hbPreview=" + nonce });
      result.cookies.set("hb-preview", ticket, {
        httpOnly: true,
        sameSite: "strict",
        secure: !isLocal(),
        path: "/",
        maxAge: 900,
      });
      return withMediaCookie(result);
    }
    return Response.json({ section });
  } catch (error) {
    if (error instanceof ContentError) return Response.json({ error: error.message }, { status: 409 });
    console.error("Content write failed", error instanceof Error ? error.name : "Error");
    return Response.json(
      { error: "Could not confirm the update. Refresh the page before retrying." },
      { status: 503 },
    );
  }
}
