import { after } from "next/server";
import { captureVisit } from "@/lib/lead-integrations";
import { isLocal } from "@/lib/hb-server";
import { visitSchema } from "@/lib/leads-core";
import { error, json, readPost, store } from "@/lib/leads-http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await readPost(request, "visits");
    if (body instanceof Response) return body;
    const parsed = visitSchema.safeParse(body);
    if (!parsed.success) return error("Invalid visit.", 400);
    const now = new Date();
    const first = await store().visit(parsed.data, now);
    if (first && !isLocal() && process.env.HB_POSTHOG_ENABLED === "true")
      after(() => captureVisit(parsed.data, now));
    return json({ success: true });
  } catch {
    return error("Visit unavailable.", 503);
  }
}
