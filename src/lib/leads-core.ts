import { createHash } from "node:crypto";
import { z } from "zod";
import { hubspotConfig, isHubspotId, type HubspotReceipt } from "./hubspot-contacts";
import { inquiryTypes, sources } from "./leads-types";
import { productionPaths } from "./production-links";
import type { Attribution, DeliveryStatus, Inquiry, InquiryReport, Submission } from "./leads-types";

export const day = 86_400_000;
const field = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .regex(/^[^\r\n]*$/)
    .default("");
const pathPattern =
  /^\/(?:(?:about|contact|privacy-policy|terms-of-use|site-map)|(?:work|rentals)(?:\/[a-z0-9][a-z0-9-]{0,139})?)?$/;

function publicPage(input: string) {
  const bare = input.split(/[?#]/, 1)[0];
  const path = bare !== "/" && bare.endsWith("/") ? bare.slice(0, -1) : bare;
  return pathPattern.test(path) || productionPaths.some((key) => path === "/" + key) ? path : "unknown";
}

function campaignName(input: string) {
  // Only explicitly approved campaign labels may enter production analytics.
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(input)) return "";
  return process.env.HB_CAMPAIGNS?.split(",")
    .map((v) => v.trim())
    .includes(input)
    ? input
    : "";
}

export const visitSchema = z.object({
  id: z.uuid(),
  source: z.enum(sources).catch("direct"),
  landingPage: z.string().catch("").transform(publicPage),
  campaign: z.string().catch("").transform(campaignName),
});

const inquirySchema = visitSchema.extend({
  visitId: z.uuid().optional().catch(undefined),
  type: z.enum(inquiryTypes),
  name: field(120).refine(Boolean),
  email: z.string().trim().max(254).email(),
  phone: field(40),
  eventType: field(100),
  eventDate: field(40),
  venue: field(200),
  gearNeeds: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(80)
        .regex(/^[^\r\n]*$/),
    )
    .max(24)
    .default([]),
  sourceItem: field(180),
  message: z.string().trim().min(1).max(5000),
  turnstileToken: z.string().max(2048).default(""),
});

export function parseInquiry(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const payload = { ...body } as Record<string, unknown>;
  // A form still open during the switchover has no type or submission UUID.
  const legacy =
    payload.type === undefined &&
    payload.id === undefined &&
    typeof payload.turnstileToken === "string" &&
    !!payload.turnstileToken;
  if (legacy) {
    const hash = createHash("sha256").update(String(payload.turnstileToken)).digest("hex");
    payload.id = [
      hash.slice(0, 8),
      hash.slice(8, 12),
      "4" + hash.slice(13, 16),
      "8" + hash.slice(17, 20),
      hash.slice(20, 32),
    ].join("-");
    payload.type = payload.sourceItem
      ? "rental"
      : payload.eventType ||
          payload.eventDate ||
          payload.venue ||
          (Array.isArray(payload.gearNeeds) && payload.gearNeeds.length)
        ? "production"
        : "general";
  }
  const parsed = inquirySchema.safeParse(payload);
  if (!parsed.success) return null;
  const { turnstileToken, visitId, ...submission } = parsed.data;
  if (submission.type !== "rental") submission.sourceItem = "";
  return { submission, visitId, turnstileToken, action: legacy ? "contact_form" : "contact" };
}

export class SubmissionConflict extends Error {}

// A customer may edit a form after a lost response. Never report success for
// new details under an old idempotency key. Ignore changing campaign tags.
export function matchesRequest(record: RecordData | undefined, data: Submission) {
  if (!record) return false;
  const fields = [
    "id",
    "name",
    "email",
    "phone",
    "type",
    "sourceItem",
    "venue",
    "eventDate",
    "eventType",
    "message",
  ] as const;
  return (
    fields.every((key) => record[key] === data[key]) &&
    JSON.stringify(record.gearNeeds) === JSON.stringify(data.gearNeeds)
  );
}

export interface Delivery {
  status: DeliveryStatus;
  attempts: number;
  providerId?: string;
  retryAt?: string;
}

export interface RecordData extends Submission {
  submittedAt: string;
  expiresAt: string;
  deliveries: Delivery[];
  integrations?: {
    hubspot?: Delivery & { portalId: string } & Partial<HubspotReceipt>;
    posthog?: Delivery & { project: string; session: string };
  };
  nextAttempt: string | null;
  lease?: string;
  sortKey?: string;
}

export function newRecord(data: Submission, now: Date, simulate: boolean, smsEnabled = false): RecordData {
  const expires = new Date(now);
  expires.setUTCFullYear(now.getUTCFullYear() + 2);
  // February 29 expires on February 28 in a non-leap year.
  if (expires.getUTCMonth() !== now.getUTCMonth()) expires.setUTCDate(0);
  return {
    ...data,
    submittedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
    // Slot zero is email. Disabled text slots have no retry time, even if SMS is enabled later.
    deliveries: Array.from({ length: 4 }, (_, index) => ({
      status: simulate ? "simulated" : index === 0 || smsEnabled ? "pending" : "disabled",
      attempts: 0,
    })),
    nextAttempt: simulate ? null : now.toISOString(),
  };
}

function contactLink(job: NonNullable<RecordData["integrations"]>["hubspot"]) {
  if (!job || job.status !== "delivered" || !isHubspotId(job.contactId)) return;
  if (job.action !== "matched" && job.action !== "created") return;
  const hub = hubspotConfig();
  if (!hub?.verified || hub.portalId !== job.portalId) return;
  return {
    hubspotContactUrl: `https://app-na2.hubspot.com/contacts/${hub.portalId}/record/0-1/${job.contactId}`,
    hubspotAction: job.action,
  };
}

export function historyRecord(record: RecordData): Inquiry {
  const { deliveries, submittedAt, expiresAt } = record;
  const entry = {
    id: record.id,
    type: record.type,
    submittedAt,
    expiresAt,
    name: record.name,
    email: record.email,
    phone: record.phone,
    message: record.message,
    eventType: record.eventType,
    eventDate: record.eventDate,
    venue: record.venue,
    sourceItem: record.sourceItem,
    gearNeeds: record.gearNeeds,
    source: record.source,
    landingPage: record.landingPage,
    campaign: record.campaign,
  };
  return {
    ...entry,
    emailStatus: deliveries[0].status,
    smsStatus: deliveries.slice(1).map((v) => v.status),
    ...(record.integrations?.hubspot && { hubspotStatus: record.integrations.hubspot.status }),
    ...contactLink(record.integrations?.hubspot),
    ...(record.integrations?.posthog && { posthogStatus: record.integrations.posthog.status }),
  };
}

type Counts = Record<string, number>;
interface Daily {
  visits?: Counts;
  inquiries?: Counts;
}

// Prefixing user labels keeps special object keys and overlapping dimensions separate.
export function counterKeys(event: Attribution, request?: Pick<Submission, "type" | "eventType">) {
  const corporate = request?.type === "production" && /^corporate(?:[ -]events?)?$/i.test(request.eventType);
  return [
    "total",
    "source:" + event.source,
    "page:" + event.landingPage,
    ...(event.campaign ? ["campaign:" + event.campaign] : []),
    ...(request ? ["type:" + request.type] : []),
    ...(corporate ? ["corporate"] : []),
  ];
}

export function summarize(days: number, metrics: Daily[]): InquiryReport {
  const visits = new Map<string, number>();
  const inquiries = new Map<string, number>();
  for (const batch of metrics) {
    for (const [label, count] of Object.entries(batch.visits ?? {}))
      visits.set(label, (visits.get(label) || 0) + count);
    for (const [label, count] of Object.entries(batch.inquiries ?? {}))
      inquiries.set(label, (inquiries.get(label) || 0) + count);
  }
  const rows = (prefix: string) =>
    [...new Set([...visits.keys(), ...inquiries.keys()])]
      .filter((k) => k.startsWith(prefix))
      .map((k) => ({
        label: k.slice(prefix.length),
        visits: visits.get(k) ?? 0,
        inquiries: inquiries.get(k) ?? 0,
      }))
      .sort((a, b) => b.inquiries - a.inquiries || b.visits - a.visits || a.label.localeCompare(b.label));
  return {
    days,
    visits: visits.get("total") ?? 0,
    inquiries: inquiries.get("total") ?? 0,
    corporateInquiries: inquiries.get("corporate") ?? 0,
    bySource: rows("source:"),
    byCampaign: rows("campaign:"),
    byLandingPage: rows("page:"),
    byType: {
      production: inquiries.get("type:production") ?? 0,
      rental: inquiries.get("type:rental") ?? 0,
      general: inquiries.get("type:general") ?? 0,
    },
  };
}
