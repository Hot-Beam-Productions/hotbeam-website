import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { CaptureError, PostHog } from "posthog-node";
import { hubspotContact } from "./hubspot-contacts";
import { visitSchema, type Delivery, type RecordData } from "./leads-core";
import { inquiryTypes, type Attribution } from "./leads-types";

type Jobs = NonNullable<RecordData["integrations"]>;
type Result = "ok" | "failed" | "retry";
const digest = (input: string) => createHash("sha256").update(input).digest("hex");
const live = () => process.env.VERCEL_ENV === "production" && process.env.HB_DELIVERY_MODE === "live";

function crm() {
  const token = process.env.HUBSPOT_ACCESS_TOKEN?.trim();
  const portalId = process.env.HUBSPOT_PORTAL_ID?.trim();
  if (live() && process.env.HB_HUBSPOT_ENABLED === "true" && token && portalId && /^\d+$/.test(portalId))
    return {
      token,
      portalId,
      verified: digest(portalId + ":" + token) === process.env.HUBSPOT_SERVICE_FINGERPRINT,
    };
}

function analytics() {
  const key = process.env.POSTHOG_PROJECT_TOKEN?.trim();
  const region = process.env.POSTHOG_REGION;
  if (process.env.NODE_ENV === "development" && process.env.HB_POSTHOG_ENABLED === "true" && !key)
    console.warn("POSTHOG_PROJECT_TOKEN is missing. PostHog capture is off.");
  if (!live() || process.env.HB_POSTHOG_ENABLED !== "true" || !key || !/^phc_[a-zA-Z0-9_-]+$/.test(key))
    return;
  if (region !== "us" && region !== "eu") return;
  return { key, host: "https://" + region + ".i.posthog.com", project: digest(region + key) };
}

// captureImmediate resolves even on transport failure. Keep the injected sender and
// receipt local to this attempt, even when the cron shares a client across inquiries.
type CaptureAttempt = { send: typeof fetch; result?: Result };
const attempts = new AsyncLocalStorage<CaptureAttempt>();
let cached: { project: string; client: PostHog } | undefined;

function analyticsClient({ key, host, project }: NonNullable<ReturnType<typeof analytics>>) {
  if (cached?.project === project) return cached.client;
  const client = new PostHog(key, {
    host,
    disableGeoip: true,
    disableRemoteConfig: true,
    disableRemoteFeatureFlags: true,
    preloadFeatureFlags: false,
    enableLocalEvaluation: false,
    enableExceptionAutocapture: false,
    captureCompression: "none",
    flushAt: 1,
    flushInterval: 0,
    fetchRetryCount: 0,
    requestTimeout: 3500,
    fetch: async (url, init) => {
      const attempt = attempts.getStore();
      if (!attempt || attempt.result || url !== host + "/i/v1/analytics/events" || init.method !== "POST")
        throw new Error("Unexpected analytics request.");
      const response = await attempt.send(url, { ...init, cache: "no-store", redirect: "error" });
      const transient = response.status === 429 || response.status >= 500 || response.status === 408;
      attempt.result = response.ok ? "ok" : transient ? "retry" : "failed";
      return response;
    },
  });
  client.on("error", (error: unknown) => {
    // The v1 API can also drop an event or ask to retry it in a successful HTTP response.
    const attempt = attempts.getStore();
    if (attempt?.result === "ok")
      attempt.result = error instanceof CaptureError && error.drops.length ? "failed" : "retry";
  });
  cached = { project, client };
  return client;
}

const sessionKey = (id: string) => digest("hotbeam/visit/" + id);

// Snapshot destinations at intake so enabling a provider or changing accounts
// never replays old requests into a new destination.
export function integrationsFor(visitId?: string): Jobs | undefined {
  const hub = crm(),
    ph = analytics();
  if (!hub && !ph) return;
  const jobs: Jobs = {};
  if (hub) jobs.hubspot = { portalId: hub.portalId, status: "pending", attempts: 0 };
  if (ph)
    jobs.posthog = {
      project: ph.project,
      session: sessionKey(visitId || randomUUID()),
      status: "pending",
      attempts: 0,
    };
  return jobs;
}

async function capture(
  config: NonNullable<ReturnType<typeof analytics>>,
  session: string,
  item: Attribution & { id: string },
  timestamp: string,
  send: typeof fetch,
  inquiry?: RecordData["type"],
): Promise<Result> {
  // No browser SDK, client IP, form values, full URLs, CRM IDs or staff phone data.
  const parsed = visitSchema.safeParse(item);
  if (!parsed.success || (inquiry && !inquiryTypes.includes(inquiry))) return "failed";
  const { landingPage, campaign, source } = parsed.data;
  const event = inquiry ? "inquiry_received" : "visit_started";
  const hash = digest("hotbeam/" + event + "/" + item.id);
  const uuid = [
    hash.slice(0, 8),
    hash.slice(8, 12),
    "4" + hash.slice(13, 16),
    "8" + hash.slice(17, 20),
    hash.slice(20, 32),
  ].join("-");
  const attempt: CaptureAttempt = { send };
  await attempts.run(attempt, () =>
    analyticsClient(config).captureImmediate({
      event,
      distinctId: session,
      timestamp: new Date(timestamp),
      uuid,
      options: { process_person_profile: false },
      properties: {
        $insert_id: uuid,
        source,
        landing_page: landingPage.replace(/^\/(work|rentals)\/.+$/, "/$1"),
        ...(campaign && { campaign }),
        ...(inquiry && { inquiry_type: inquiry }),
      },
    }),
  );
  return attempt.result ?? "retry";
}

export async function captureVisit(item: Attribution & { id: string }, now: Date, send = fetch) {
  const ph = analytics();
  if (!ph) return;
  try {
    if ((await capture(ph, sessionKey(item.id), item, now.toISOString(), send)) === "ok") return;
  } catch {
    /* Keep first-party reporting independent of external analytics. */
  }
  console.warn("Visit analytics unavailable.");
}

// Each provider can be retried after an abandoned lease. CRM writes only create
// missing contacts, and analytics retries use a stable UUID and timestamp.
export async function syncIntegrations(record: RecordData, now: Date, send = fetch): Promise<Jobs> {
  const jobs = { ...record.integrations };
  async function sync<T extends Delivery>(job: T, run?: () => Promise<Result>): Promise<T> {
    if (job.status !== "pending" && !(job.retryAt && job.retryAt <= now.toISOString())) return job;
    const next = { ...job };
    delete next.retryAt;
    if (!run) return { ...next, status: "disabled" };
    next.attempts++;
    const result = await run().catch(() => "retry");
    next.status = result === "ok" ? "delivered" : "failed";
    if (result === "retry" && next.attempts < 5)
      next.retryAt = new Date(now.getTime() + 60000 * [5, 30, 60, 120][next.attempts - 1]).toISOString();
    return next;
  }
  const hub = crm(),
    ph = analytics();
  const { hubspot, posthog } = jobs;
  const [contact, event] = await Promise.all([
    hubspot &&
      sync(
        hubspot,
        hub?.portalId === hubspot.portalId && hub
          ? () => (hub.verified ? hubspotContact(record, hub, send) : Promise.resolve("failed" as const))
          : undefined,
      ),
    posthog &&
      sync(
        posthog,
        ph?.project === posthog.project && ph
          ? () => capture(ph, posthog.session, record, record.submittedAt, send, record.type)
          : undefined,
      ),
  ]);
  if (contact) jobs.hubspot = contact;
  if (event) jobs.posthog = event;
  return jobs;
}
