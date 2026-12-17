import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import type { Firestore } from "@google-cloud/firestore";
import { captureVisit, integrationsFor, syncIntegrations } from "../src/lib/lead-integrations";
import { historyRecord, newRecord, parseInquiry, type RecordData } from "../src/lib/leads-core";
import { inbox, LiveLeads } from "../src/lib/leads-storage";
import { deliver } from "../src/lib/leads-delivery";

// All account IDs and credentials are fixtures. Every sender is injected.
const production = {
  VERCEL_ENV: "production",
  HB_DELIVERY_MODE: "live",
  HB_SMS_ENABLED: "false",
  HB_POSTHOG_ENABLED: "true",
  HB_HUBSPOT_ENABLED: "true",
  HB_CAMPAIGNS: "fall-show",
  POSTHOG_REGION: "us",
  POSTHOG_PROJECT_TOKEN: "phc_test_only",
  HUBSPOT_PORTAL_ID: "87654",
  HUBSPOT_ACCESS_TOKEN: "test-credential",
  HUBSPOT_SERVICE_FINGERPRINT: createHash("sha256").update("87654:test-credential").digest("hex"),
};
function resetFixtureSettings() {
  Object.assign(process.env, production);
}
resetFixtureSettings();
beforeEach(resetFixtureSettings);
const now = new Date("2026-01-01T01:00:00Z");
const visitId = randomUUID();
const payload = {
  id: randomUUID(),
  visitId,
  type: "rental",
  name: "Sample Planner",
  email: "person@example.test",
  phone: "+12025550111",
  message: "Private inquiry",
  venue: "Secret location",
  gearNeeds: ["Lights"],
  eventType: "Banquet",
  eventDate: "Tomorrow",
  sourceItem: "Example rental",
  landingPage: "/rentals/person-private?email=person@example.test",
  source: "ai",
  campaign: "fall-show",
};
const submission = parseInquiry(payload)!.submission;
const visit = { ...submission, id: visitId, landingPage: payload.landingPage };
const posthog = "https://us.i.posthog.com/i/v1/analytics/events";
const accepted = () => Response.json({ results: {} });
const auth = "https://api.hubapi.com/account-info/v3/details";

function queued(): RecordData {
  return { ...newRecord(submission, now, false), integrations: integrationsFor(visitId) };
}

test("integrations require live production and explicit provider opt-ins", async () => {
  const calls: string[] = [];
  const send: typeof fetch = async (url) => {
    calls.push(String(url));
    return Response.json({});
  };
  for (const overrides of [
    { VERCEL_ENV: "preview" },
    { VERCEL_ENV: "" },
    { HB_DELIVERY_MODE: "simulated" },
    { HB_POSTHOG_ENABLED: "1", HB_HUBSPOT_ENABLED: "false" },
    { POSTHOG_REGION: "invalid", HUBSPOT_PORTAL_ID: "not-a-portal" },
    { POSTHOG_PROJECT_TOKEN: "personal-token", HUBSPOT_ACCESS_TOKEN: "" },
  ]) {
    Object.assign(process.env, production, overrides);
    assert.equal(integrationsFor(visitId), undefined);
    await captureVisit(visit, now, send);
  }
  Object.assign(process.env, production);
  for (const simulate of [true, false]) {
    const old = newRecord(submission, now, simulate);
    assert.deepEqual(await syncIntegrations(old, now, send), {});
    assert.equal(historyRecord(old).hubspotStatus, undefined);
  }
  assert.deepEqual(calls, []);
});

test("acceptance snapshots only new destinations and never retrofits a repeated request", async () => {
  const records = new Map<string, RecordData>();
  const tx = {
    get: async (key: string) => ({ data: () => records.get(key) }),
    create: (key: string, value: RecordData) => records.set(key, value),
    set: () => {}, // daily counter
  };
  const store = new LiveLeads({
    collection: (collection: string) => ({ doc: (id: string) => collection + "/" + id }),
    runTransaction: (body: (txn: typeof tx) => Promise<boolean>) => body(tx),
  } as unknown as Firestore);
  process.env.HB_POSTHOG_ENABLED = process.env.HB_HUBSPOT_ENABLED = "false";
  assert.equal(await store.accept(submission, now, visitId), true);
  Object.assign(process.env, production);
  assert.equal(await store.accept(submission, now, visitId), false);
  assert.equal(records.get(inbox + "/" + submission.id)?.integrations, undefined);
  const next = { ...submission, id: randomUUID() };
  assert.equal(await store.accept(next, now, visitId), true);
  const saved = records.get(inbox + "/" + next.id)!;
  assert.equal(saved.integrations?.posthog?.status, "pending");
  assert.equal(saved.integrations?.hubspot?.status, "pending");
  assert.equal(saved.deliveries.length, 4);
  assert(!JSON.stringify(saved).includes(visitId));
  assert(!JSON.stringify(saved).includes(production.HUBSPOT_ACCESS_TOKEN));
  assert(!JSON.stringify(saved).includes(production.POSTHOG_PROJECT_TOKEN));
  saved.deliveries[1].providerId = "private-sms-receipt";
  const history = historyRecord(saved);
  assert.equal(history.hubspotStatus, "pending");
  assert.equal(history.posthogStatus, "pending");
  assert.deepEqual(history.smsStatus, ["disabled", "disabled", "disabled"]);
  assert.doesNotMatch(
    JSON.stringify(history),
    /private-sms-receipt|providerId|session|portalId|project|integrations/,
  );
});

test("disabled providers and changed destinations never receive queued requests, even after re-enabling", async () => {
  const calls: string[] = [];
  const send: typeof fetch = async (url) => {
    calls.push(String(url));
    return Response.json({});
  };
  for (const overrides of [
    { HB_POSTHOG_ENABLED: "false", HB_HUBSPOT_ENABLED: "false" },
    { POSTHOG_PROJECT_TOKEN: "phc_other", HUBSPOT_PORTAL_ID: "98765" },
    { POSTHOG_REGION: "eu", HUBSPOT_PORTAL_ID: "98765" },
  ]) {
    const row = queued();
    Object.assign(process.env, overrides);
    row.integrations = await syncIntegrations(row, now, send);
    assert.equal(row.integrations.hubspot?.status, "disabled");
    assert.equal(row.integrations.posthog?.status, "disabled");
    Object.assign(process.env, production);
    assert.deepEqual(await syncIntegrations(row, now, send), row.integrations);
  }
  assert.deepEqual(calls, []);
});

test("PostHog links a visit to an inquiry without CRM data, staff details or a raw visit ID", async () => {
  process.env.HB_HUBSPOT_ENABLED = "false";
  const parsed = parseInquiry(payload)!;
  assert.equal(parsed.visitId, visitId);
  assert(!("visitId" in parsed.submission));
  for (const invalid of [undefined, null, "person@example.test"]) {
    assert.equal(parseInquiry({ ...payload, visitId: invalid })?.visitId, undefined);
  }
  const row = queued();
  row.deliveries[1].providerId = "private-sms-receipt";
  const requests: Request[] = [];
  const send: typeof fetch = async (url, options) => {
    requests.push(new Request(url, options));
    return accepted();
  };
  await captureVisit(visit, now, send);
  row.integrations = await syncIntegrations(row, now, send);
  assert.equal(row.integrations.posthog?.status, "delivered");
  assert.equal(requests.length, 2);
  const events = await Promise.all(
    requests.map(async (req) => {
      const body = await req.json();
      assert.deepEqual(Object.keys(body).sort(), ["batch", "created_at"]);
      assert.equal(body.batch.length, 1);
      return body.batch[0];
    }),
  );
  assert.notEqual(events[0].uuid, events[1].uuid);
  for (const [index, req] of requests.entries()) {
    assert.equal(req.url, posthog);
    assert.equal(req.method, "POST");
    assert.equal(req.redirect, "error");
    assert.equal(req.cache, "no-store");
    assert.equal(req.headers.get("authorization"), "Bearer " + production.POSTHOG_PROJECT_TOKEN);
    assert.equal(req.headers.get("posthog-attempt"), "1");
    assert.equal(req.headers.get("content-encoding"), null);
    assert(!req.headers.has("x-forwarded-for") && !req.headers.has("cookie"));
    const { uuid } = events[index];
    assert.match(uuid, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i);
    assert.match(events[index].properties.$lib_version, /^6\./);
    assert.deepEqual(events[index], {
      event: index ? "inquiry_received" : "visit_started",
      distinct_id: row.integrations.posthog?.session,
      timestamp: now.toISOString(),
      uuid,
      options: { process_person_profile: false },
      properties: {
        $lib: "posthog-node",
        $lib_version: events[index].properties.$lib_version,
        $insert_id: uuid,
        $is_server: true,
        $geoip_disable: true,
        source: "ai",
        landing_page: "/rentals",
        campaign: "fall-show",
        ...(index && { inquiry_type: "rental" }),
      },
    });
  }
  for (const value of [
    visitId,
    payload.id,
    payload.email,
    payload.phone,
    "person-private",
    "private-sms-receipt",
  ])
    assert(!JSON.stringify(events).includes(value));
  assert.equal(historyRecord(row).posthogStatus, "delivered");
});

test("HubSpot can complete while PostHog retries the same event without losing or duplicating alerts", async () => {
  const row = queued();
  const deliveries = structuredClone(row.deliveries);
  const urls: string[] = [];
  const events: unknown[] = [];
  const send: typeof fetch = async (url, init) => {
    urls.push(String(url));
    if (url === auth)
      return Response.json({
        portalId: 87654,
      });
    if (String(url).endsWith("/contacts/search")) {
      return Response.json({ total: 1, results: [{ properties: { email: submission.email } }] });
    }
    events.push(JSON.parse(String(init?.body)).batch[0]);
    return events.length === 1 ? new Response(null, { status: 429 }) : accepted();
  };
  row.integrations = await syncIntegrations(row, now, send);
  assert.equal(historyRecord(row).hubspotStatus, "delivered");
  assert.equal(row.integrations.posthog?.status, "failed");
  const retry = new Date(row.integrations.posthog!.retryAt!);
  assert(retry > now);
  await syncIntegrations(row, now, send);
  assert.equal(events.length, 1);
  row.integrations = await syncIntegrations(row, retry, send);
  assert.equal(row.integrations.posthog?.status, "delivered");
  assert.equal(row.integrations.posthog?.retryAt, undefined);
  await syncIntegrations(row, retry, send);
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], events[1]);
  assert.equal(urls.filter((url) => url === auth).length, 1);
  assert.deepEqual(row.deliveries, deliveries);
});

test("permanent HubSpot failure is isolated, PostHog drops unapproved labels and private paths", async () => {
  const row = { ...queued(), landingPage: "/admin/inquiries", campaign: "private-user" };
  const requests: Request[] = [];
  row.integrations = await syncIntegrations(row, now, async (url, init) => {
    requests.push(new Request(url, init));
    return url === auth ? new Response(null, { status: 401 }) : accepted();
  });
  assert.equal(row.integrations.hubspot?.status, "failed");
  assert.equal(row.integrations.hubspot?.retryAt, undefined);
  assert.equal(row.integrations.posthog?.status, "delivered");
  assert.equal(requests.length, 2);
  const { properties } = (await requests.find((req) => req.url === posthog)!.json()).batch[0];
  assert.equal(properties.landing_page, "unknown");
  assert(!("campaign" in properties));
});

test("PostHog keeps concurrent HTTP errors, event rejections and accepted events separate", async () => {
  process.env.HB_HUBSPOT_ENABLED = "false";
  process.env.POSTHOG_REGION = "eu";
  const requests: Request[] = [];
  const outcomes = ["ok", "drop", "retry", "transient", "permanent", "timeout", "invalid"];
  const results = await Promise.all(
    outcomes.map(async (outcome) => {
      const row = { ...queued(), id: randomUUID() };
      const jobs = await syncIntegrations(row, now, async (url, init) => {
        const request = new Request(url, init);
        requests.push(request);
        const { uuid } = (await request.json()).batch[0];
        if (outcome === "transient") return new Response(null, { status: 503 });
        if (outcome === "permanent") return new Response(null, { status: 400 });
        if (outcome === "timeout") throw new Error("Connection timed out");
        if (outcome === "invalid") return new Response("not JSON");
        return Response.json({ results: { [uuid]: { result: outcome } } });
      });
      return [jobs.posthog?.status, !!jobs.posthog?.retryAt];
    }),
  );
  assert.equal(requests.length, outcomes.length);
  assert(requests.every((req) => req.url === "https://eu.i.posthog.com/i/v1/analytics/events"));
  assert.deepEqual(results, [
    ["delivered", false],
    ["failed", false],
    ["failed", true],
    ["failed", true],
    ["failed", false],
    ["failed", true],
    ["failed", true],
  ]);
});

test("PostHog never follows a redirect or logs transport error details", async (t) => {
  process.env.HB_HUBSPOT_ENABLED = "false";
  const messages: unknown[][] = [];
  t.mock.method(console, "warn", (...args: unknown[]) => messages.push(args));
  t.mock.method(console, "error", (...args: unknown[]) => messages.push(args));
  const urls: string[] = [];
  const jobs = await syncIntegrations(queued(), now, async (url) => {
    urls.push(String(url));
    return Response.redirect("https://other.example.test", 307);
  });
  assert.deepEqual(urls, [posthog]);
  assert.equal(jobs.posthog?.status, "failed");
  await captureVisit(visit, now, async () => {
    throw new Error(production.POSTHOG_PROJECT_TOKEN + " " + payload.email);
  });
  assert.deepEqual(messages, [["Visit analytics unavailable."]]);
});

test("a key changed without reverifying the Hot Beam portal cannot send contacts", async () => {
  process.env.HB_POSTHOG_ENABLED = "false";
  const row = queued();
  process.env.HUBSPOT_ACCESS_TOKEN = "other-key";
  let calls = 0;
  const result = await syncIntegrations(row, now, async () => {
    calls++;
    return Response.json({});
  });
  assert.equal(calls, 0);
  assert.equal(result.hubspot?.status, "failed");
});

test("HubSpot links exact matches, new contacts and reconciled conflicts without extra requests", async () => {
  process.env.HB_POSTHOG_ENABLED = "false";
  const contactId = "9007199254740993";
  for (const scenario of ["matched", "created", "conflict"]) {
    const row = queued();
    const calls: string[] = [];
    row.integrations = await syncIntegrations(row, now, async (url) => {
      calls.push(String(url));
      if (url === auth) return Response.json({ portalId: 87654 });
      if (String(url).endsWith("/contacts/search")) {
        if (scenario !== "matched" && calls.length === 2) return Response.json({ total: 0, results: [] });
        return Response.json({ total: 1, results: [{ id: contactId, properties: { email: submission.email } }] });
      }
      if (scenario === "conflict") return new Response(null, { status: 409 });
      return Response.json({ id: contactId }, { status: 201 });
    });
    assert.equal(calls.length, scenario === "matched" ? 2 : scenario === "created" ? 3 : 4);
    const action = scenario === "created" ? "created" : "matched";
    assert.deepEqual(row.integrations.hubspot, {
      portalId: "87654",
      status: "delivered",
      attempts: 1,
      contactId,
      action,
    });
    const dto = historyRecord(row);
    assert.equal(dto.hubspotContactUrl, "https://app-na2.hubspot.com/contacts/87654/record/0-1/" + contactId);
    assert.equal(dto.hubspotAction, action);
    assert(!("contactId" in dto || "portalId" in dto || "integrations" in dto));
  }
});

test("malformed and ambiguous HubSpot results never persist contact identifiers", async () => {
  process.env.HB_POSTHOG_ENABLED = "false";
  for (const id of ["123?x", "0", "0001", "../2", "1e2", "12345678901234567890", -2, 9.1, 2 ** 53, ["5"]]) {
    for (const create of [false, true]) {
      const jobs = await syncIntegrations(queued(), now, async (url) => {
        if (url === auth) return Response.json({ portalId: 87654 });
        if (!create) return Response.json({ total: 1, results: [{ id, properties: { email: submission.email } }] });
        if (String(url).endsWith("/contacts/search")) return Response.json({ total: 0, results: [] });
        return Response.json({ id }, { status: 201 });
      });
      assert(jobs.hubspot && !("contactId" in jobs.hubspot || "action" in jobs.hubspot));
    }
  }
  for (const [total, email] of [[2, submission.email], [1, "different@example.test"]] as const) {
    const jobs = await syncIntegrations(queued(), now, async (url) =>
      url === auth
        ? Response.json({ portalId: 87654 })
        : Response.json({ total, results: [{ id: "8", properties: { email } }] }),
    );
    assert(jobs.hubspot && !("contactId" in jobs.hubspot || "action" in jobs.hubspot));
  }
  for (const status of [201, 403, 503]) {
    const jobs = await syncIntegrations(queued(), now, async (url) => {
      if (url === auth) return Response.json({ portalId: 87654 });
      if (String(url).endsWith("/contacts/search")) return Response.json({ total: 0, results: [] });
      return Response.json({ id: "8", properties: { email: "different@example.test" } }, { status });
    });
    assert(jobs.hubspot && !("contactId" in jobs.hubspot || "action" in jobs.hubspot));
  }
});

test("inquiry history hides links for changed portals, unverified credentials and invalid job data", () => {
  const row = queued();
  const job = row.integrations!.hubspot!;
  Object.assign(job, { status: "delivered", contactId: "908", action: "matched" });
  assert(historyRecord(row).hubspotContactUrl);
  const hidden = () => {
    const dto = historyRecord(row);
    assert.equal(dto.hubspotStatus, job.status);
    assert(!("hubspotContactUrl" in dto || "hubspotAction" in dto));
  };
  process.env.HUBSPOT_PORTAL_ID = "87655";
  process.env.HUBSPOT_SERVICE_FINGERPRINT = createHash("sha256").update("87655:test-credential").digest("hex");
  hidden();
  process.env.HUBSPOT_PORTAL_ID = production.HUBSPOT_PORTAL_ID;
  hidden();
  resetFixtureSettings();
  process.env.HB_HUBSPOT_ENABLED = "false";
  hidden();
  resetFixtureSettings();
  for (const overrides of [{ contactId: "908/../1" }, { action: "unknown" }, { status: "failed" }]) {
    const original = { ...job };
    Object.assign(job, overrides);
    hidden();
    Object.assign(job, original);
  }
});

test("retrying a CRM failure does not resend mail, staff texts or analytics", async () => {
  const row = queued();
  row.submittedAt = row.nextAttempt = new Date().toISOString();
  row.expiresAt = new Date(Date.now() + 86400000).toISOString();
  process.env.HB_MAIL_SECRET = randomUUID();
  const tx = {
    get: async () => ({ data: () => structuredClone(row) }),
    update: (_: unknown, fields: object) => Object.assign(row, fields),
  };
  const db = {
    collection: () => ({ doc: () => ({}) }),
    runTransaction: (body: (txn: typeof tx) => Promise<unknown>) => body(tx),
  } as unknown as Firestore;
  const calls: string[] = [];
  const send: typeof fetch = async (url) => {
    calls.push(String(url));
    if (url === auth)
      return calls.filter((call) => call === auth).length === 1
        ? new Response(null, { status: 429 })
        : Response.json({ portalId: 87654 });
    if (String(url).endsWith("/contacts/search"))
      return Response.json({ total: 1, results: [{ id: "902", properties: { email: submission.email } }] });
    if (url === posthog) return accepted();
    return Response.json({ id: "mail-receipt" });
  };
  try {
    await deliver(db, row.id, send);
    assert.equal(row.deliveries[0].status, "sent");
    assert.equal(row.integrations?.posthog?.status, "delivered");
    assert.equal(row.integrations?.hubspot?.status, "failed");
    assert(row.nextAttempt && row.nextAttempt === row.integrations?.hubspot?.retryAt);
    await deliver(db, row.id, send);
    assert.equal(calls.length, 3);
    row.integrations!.hubspot!.retryAt = row.nextAttempt = new Date().toISOString();
    await deliver(db, row.id, send);
    assert.equal(row.integrations?.hubspot?.status, "delivered");
    assert.equal(row.integrations?.hubspot?.contactId, "902");
    assert.equal(historyRecord(row).hubspotAction, "matched");
    assert.equal(row.nextAttempt, null);
    assert.equal(calls.length, 5);
    assert.equal(calls.filter((call) => call === posthog).length, 1);
    assert.equal(calls.filter((call) => call.includes("workers.dev")).length, 1);
    assert(!calls.some((call) => call.includes("twilio")));
  } finally {
    delete process.env.HB_MAIL_SECRET;
  }
});
