import { visitSchema } from "@/lib/leads-core";
import { error, json, readPost, store } from "@/lib/leads-http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await readPost(request, "visits");
    if (body instanceof Response) return body;
    const parsed = visitSchema.safeParse(body);
    if (!parsed.success) return error("Invalid visit.", 400);
    await store().visit(parsed.data, new Date());
    return json({ success: true });
  } catch {
    return error("Visit unavailable.", 503);
  }
}
