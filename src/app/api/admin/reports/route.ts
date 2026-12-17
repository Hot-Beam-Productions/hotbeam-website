import { isLocal, requireEditor } from "@/lib/hb-server";
import { posthogProject } from "@/lib/integration-status";
import { error, json, store } from "@/lib/leads-http";

export const runtime = "nodejs";

// The dashboard and reports use aggregate counters. Neither needs a copy of the inbox.
export async function GET(request: Request) {
  const editor = await requireEditor(request).catch(() => null);
  if (!editor?.canReadInquiries) return error("Access denied.", 403);
  const days = Number(new URL(request.url).searchParams.get("days") || 30);
  if (![30, 60, 90].includes(days)) return error("Invalid reporting period.", 400);
  try {
    const report = await store().report(days, new Date());
    return json({ report, posthogUrl: isLocal() ? null : posthogProject(process.env) });
  } catch {
    return error("Could not load inquiry totals.", 503);
  }
}
