import { summarizeDelivery } from "@/lib/delivery-health";
import { getDb, isLocal, requireEditor } from "@/lib/hb-server";
import type { RecordData } from "@/lib/leads-core";
import { error, json } from "@/lib/leads-http";
import { inbox, LocalLeads } from "@/lib/leads-storage";

export const runtime = "nodejs";
const sampleSize = 25;

async function recent(now: Date) {
  if (isLocal()) {
    const { records } = await new LocalLeads().list(30, "", now);
    return records.slice(0, sampleSize);
  }
  // Avoid reading messages, contact information or the separate traffic report.
  const snapshot = await getDb()
    .collection(inbox)
    .orderBy("sortKey", "desc")
    .select("expiresAt", "deliveries", "integrations.hubspot.status", "integrations.posthog.status")
    .limit(sampleSize)
    .get();
  return snapshot.docs
    .map((doc) => doc.data() as Pick<RecordData, "expiresAt" | "deliveries" | "integrations">)
    .filter((row) => row.expiresAt > now.toISOString())
    .map(({ deliveries, integrations }) => ({
      emailStatus: deliveries[0].status,
      smsStatus: deliveries.slice(1).map((job) => job.status),
      hubspotStatus: integrations?.hubspot?.status,
      posthogStatus: integrations?.posthog?.status,
    }));
}

export async function GET(request: Request) {
  const editor = await requireEditor(request).catch(() => null);
  if (!editor?.canReadInquiries) return error("Access denied.", 403);
  try {
    return json(summarizeDelivery(await recent(new Date())));
  } catch {
    return error("Could not load delivery results.", 503);
  }
}
