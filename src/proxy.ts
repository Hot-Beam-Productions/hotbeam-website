import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const local =
    process.env.HB_LOCAL_PREVIEW === "1" && !process.env.VERCEL && process.env.NODE_ENV !== "production";
  if (local && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get("host") ?? "")) {
    return new NextResponse("Private preview", { status: 403 });
  }
  const headers = new Headers(request.headers);
  headers.delete("x-hb-preview");
  const preview = request.nextUrl.searchParams.get("hbPreview");
  if (preview && request.cookies.has("hb-preview")) headers.set("x-hb-preview", preview);
  const res = NextResponse.next({ request: { headers } });
  if (
    local ||
    process.env.VERCEL_ENV === "preview" ||
    preview ||
    request.nextUrl.pathname.startsWith("/admin") ||
    (request.nextUrl.pathname.startsWith("/api/") && !request.nextUrl.pathname.startsWith("/api/media/"))
  ) {
    res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.headers.set("Cache-Control", "private, no-store");
  }
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
