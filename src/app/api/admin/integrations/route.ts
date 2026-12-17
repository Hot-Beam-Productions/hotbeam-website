import { isLocal, requireEditor } from "@/lib/hb-server";
import { integrationStatus } from "@/lib/integration-status";
import { error, json } from "@/lib/leads-http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const editor = await requireEditor(request).catch(() => null);
  if (!editor?.canReadInquiries) return error("Access denied.", 403);
  try {
    return json(await integrationStatus(isLocal() ? {} : process.env, fetch));
  } catch {
    return error("Could not check integrations.", 503);
  }
}
