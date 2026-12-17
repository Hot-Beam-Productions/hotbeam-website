import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { GET } from "../src/app/api/admin/integrations/route";
import { integrationStatus } from "../src/lib/integration-status";

const fixture = {
  VERCEL_ENV: "production",
  HB_DELIVERY_MODE: "live",
  HB_MAIL_SECRET: "mail-fixture".repeat(3),
  HB_HUBSPOT_ENABLED: "true",
  HUBSPOT_ACCESS_TOKEN: "fake-contact-key",
  HUBSPOT_PORTAL_ID: "12345",
  HUBSPOT_SERVICE_FINGERPRINT: createHash("sha256").update("12345:fake-contact-key").digest("hex"),
  HUBSPOT_ZOHO_ACCOUNT_ID: "34567",
  HB_POSTHOG_ENABLED: "true",
  POSTHOG_PROJECT_TOKEN: "phc_analytics_fixture",
  POSTHOG_REGION: "us",
  POSTHOG_PROJECT_ID: "782",
  HB_SMS_ENABLED: "true",
  TWILIO_FROM: "+12025550100",
  TWILIO_ACCOUNT_SID: "AC" + "1".repeat(32),
  TWILIO_API_KEY_SID: "SK" + "2".repeat(32),
  TWILIO_API_KEY_SECRET: "fake-secret",
  HB_SMS_DANIEL: "+12025550101",
  HB_SMS_BEAU: "+12025550102",
  HB_SMS_CAMDAN: "+12025550103",
};

test("only inquiry readers can see private, uncached integration status", async (t) => {
  const request = () =>
    new Request("http://localhost/api/admin/integrations", { headers: { host: "localhost" } });
  // Use an isolated test environment. Even a preview with live credentials must never contact a service.
  const original = process.env;
  const network = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  try {
    process.env = { NODE_ENV: "test" };
    assert.equal((await GET(request())).status, 403);
    process.env = { ...fixture, NODE_ENV: "test", HB_LOCAL_PREVIEW: "1", HB_LOCAL_ROLE: "editor" };
    const denied = await GET(request());
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(await denied.json(), { success: false, error: "Access denied." });
    process.env.HB_LOCAL_ROLE = "reader";
    const allowed = await GET(request());
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get("Cache-Control"), "private, no-store");
    const data = await allowed.json();
    assert.equal(data.hubspot.status, "off");
    assert.equal(data.hubspot.url, null);
    assert.equal(data.posthog.url, null);
    assert.equal(data.zoho.syncUrl, null);
    assert.equal(network.mock.callCount(), 0);
  } finally {
    process.env = original;
  }
});

test("one bounded HubSpot account read returns only flags, status and validated links", async () => {
  const requests: Request[] = [];
  const result = await integrationStatus(fixture, async (url, options) => {
    requests.push(new Request(url, options));
    return Response.json({ portalId: 12345, email: "private@example.test", metadata: "upstream-private" });
  });
  assert.equal(requests.length, 1);
  const [req] = requests;
  assert.equal(req.url, "https://api.hubapi.com/account-info/v3/details");
  assert.equal(req.method, "GET");
  assert.equal(req.body, null);
  assert.equal(req.redirect, "error");
  assert.equal(req.cache, "no-store");
  assert.equal(req.headers.get("Authorization"), "Bearer " + fixture.HUBSPOT_ACCESS_TOKEN);
  const configured = { enabled: true, configured: true, status: "configured" };
  assert.deepEqual(result, {
    gmail: { ...configured, url: "https://mail.google.com/" },
    hubspot: {
      ...configured,
      status: "verified",
      url: "https://app-na2.hubspot.com/contacts/12345/objects/0-1/views/all/list",
      connectedAppsUrl: "https://app-na2.hubspot.com/connected-apps/12345/installed",
    },
    posthog: { ...configured, url: "https://us.posthog.com/project/782" },
    twilio: { ...configured, url: "https://console.twilio.com/" },
    zoho: {
      status: "external",
      url: "https://books.zoho.com/",
      syncUrl: "https://app-na2.hubspot.com/data-sync/12345/app/284309/account/34567/settings/object-view",
    },
  });
});

test("off, unpinned and misrouted HubSpot credentials cannot make requests", async () => {
  const calls: string[] = [];
  const send: typeof fetch = async (url) => {
    calls.push(String(url));
    return Response.json({});
  };
  for (const overrides of [
    { VERCEL_ENV: "preview" },
    { HB_DELIVERY_MODE: "simulated" },
    { HB_HUBSPOT_ENABLED: "1" },
  ]) {
    const result = await integrationStatus({ ...fixture, ...overrides }, send);
    assert.equal(result.hubspot.status, "off");
    assert.equal(result.hubspot.enabled, false);
  }
  const missing = await integrationStatus({ ...fixture, HUBSPOT_SERVICE_FINGERPRINT: "" }, send);
  assert.equal(missing.hubspot.status, "missing");
  for (const overrides of [{ HUBSPOT_PORTAL_ID: "98765" }, { HUBSPOT_ACCESS_TOKEN: "different-token" }]) {
    const result = await integrationStatus({ ...fixture, ...overrides }, send);
    assert.equal(result.hubspot.status, "mismatch");
    assert.equal(result.hubspot.configured, false);
    assert.equal(result.zoho.syncUrl, null);
  }
  assert.deepEqual(calls, []);
});

test("a wrong portal, invalid response or timeout never yields a verified connection or exposes details", async () => {
  const wrong = await integrationStatus(fixture, async () => Response.json({ portalId: "98765" }));
  assert.equal(wrong.hubspot.status, "mismatch");
  assert.equal(wrong.hubspot.url, null);
  assert.equal(wrong.zoho.syncUrl, null);
  for (const send of [
    async () => {
      throw new Error("upstream-private");
    },
    async () => new Response("upstream-private", { status: 403 }),
    async () => new Response("upstream-private"),
    async () => Response.json({ portalId: ["12345"] }),
  ]) {
    const result = await integrationStatus(fixture, send);
    assert.equal(result.hubspot.status, "unavailable");
    assert(!JSON.stringify(result).includes("upstream-private"));
    assert.equal(result.gmail.status, "configured");
  }
});

test("no arbitrary link or incomplete mail, analytics or SMS configuration passes local validation", async () => {
  const send = async () => Response.json({ portalId: "12345" });
  for (const bad of ["0", "-12", "https://other.example.test", "12/../345", "1?next=other", "1e5"]) {
    const result = await integrationStatus(
      { ...fixture, HUBSPOT_PORTAL_ID: bad, POSTHOG_PROJECT_ID: bad },
      send,
    );
    assert.equal(result.hubspot.url, null);
    assert.equal(result.hubspot.connectedAppsUrl, null);
    assert.equal(result.zoho.syncUrl, null);
    assert.equal(result.posthog.url, null);
    const books = await integrationStatus({ ...fixture, HUBSPOT_ZOHO_ACCOUNT_ID: bad }, send);
    assert.equal(books.zoho.syncUrl, null);
  }
  const missing = await integrationStatus(
    {
      ...fixture,
      HB_MAIL_SECRET: "short",
      POSTHOG_REGION: "other",
      HB_SMS_CAMDAN: fixture.HB_SMS_BEAU,
    },
    send,
  );
  assert.equal(missing.gmail.status, "missing");
  assert.equal(missing.posthog.status, "missing");
  assert.equal(missing.posthog.url, null);
  assert.equal(missing.twilio.status, "missing");
  const off = await integrationStatus(
    {
      ...fixture,
      HB_SMS_ENABLED: "false",
      TWILIO_API_KEY_SECRET: "",
      POSTHOG_REGION: "eu",
    },
    send,
  );
  assert.equal(off.twilio.status, "off");
  assert.equal(off.twilio.configured, false);
  assert.equal(off.posthog.url, "https://eu.posthog.com/project/782");
  const staged = await integrationStatus({ ...fixture, HB_SMS_ENABLED: "false" }, send);
  assert.equal(staged.twilio.configured, true);
  assert.equal(staged.twilio.enabled, false);
  assert.equal(staged.twilio.status, "off");
});
