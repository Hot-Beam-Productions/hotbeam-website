import { NextResponse } from "next/server";
import { mediaCookie } from "@/lib/hb-media";
import { isLocal } from "@/lib/hb-server";

export { POST } from "@/app/api/upload/route";

export async function DELETE() {
  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  const expired = { maxAge: 0, httpOnly: true, sameSite: "strict", secure: !isLocal() } as const;
  response.cookies.set(mediaCookie, "", { ...expired, path: "/api/media" });
  response.cookies.set("hb-preview", "", { ...expired, path: "/" });
  return response;
}
