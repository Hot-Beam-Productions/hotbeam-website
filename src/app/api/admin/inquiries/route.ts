import { requireEditor } from "@/lib/hb-server";
import { error, json, store } from "@/lib/leads-http";
import { validCursor } from "@/lib/leads-storage";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const editor = await requireEditor(request).catch(() => null);
  if (!editor?.canReadInquiries) return error("Access denied.", 403);
  const params = new URL(request.url).searchParams;
  const days = Number(params.get("days") || 30);
  const cursor = params.get("cursor") ?? "";
  if (![30, 60, 90].includes(days) || (cursor && !validCursor.test(cursor)))
    return error("Invalid filters.", 400);
  try {
    return json(await store().list(days, cursor, new Date()));
  } catch {
    return error("Could not load inquiries.", 503);
  }
}
