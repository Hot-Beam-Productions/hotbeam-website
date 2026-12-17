import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../src/app/api/admin/inquiries/health/route";
import { needsAttention, summarizeDelivery } from "../src/lib/delivery-health";
import { LocalLeads } from "../src/lib/leads-storage";

test("delivery totals separate provider acceptance, missing jobs, disabled alerts and failed recipients", () => {
  const results = summarizeDelivery([
    { emailStatus: "sent", smsStatus: ["disabled", "disabled", "disabled"] },
    {
      emailStatus: "failed",
      smsStatus: ["delivered", "unknown", "failed"],
      hubspotStatus: "failed",
      posthogStatus: "pending",
    },
    {
      emailStatus: "delivered",
      smsStatus: ["pending", "sent", "sending"],
      hubspotStatus: "delivered",
      posthogStatus: "disabled",
    },
  ]);
  assert.deepEqual(results, {
    sample: 3,
    attention: 1,
    counts: {
      gmail: { sent: 1, failed: 1, delivered: 1 },
      hubspot: { missing: 1, failed: 1, delivered: 1 },
      posthog: { missing: 1, pending: 1, disabled: 1 },
      twilio: { disabled: 3, delivered: 1, unknown: 1, failed: 1, pending: 1, sent: 1, sending: 1 },
    },
  });
  assert.equal(summarizeDelivery([]).sample, 0);
});

test("attention filter includes any failed or unconfirmed delivery and ignores normal waiting states", () => {
  const row = { emailStatus: "sent" as const, smsStatus: [] };
  assert.equal(needsAttention({ ...row, hubspotStatus: "failed" }), true);
  assert.equal(needsAttention({ ...row, posthogStatus: "failed" }), true);
  assert.equal(needsAttention({ ...row, smsStatus: ["delivered", "unknown", "sent"] }), true);
  assert.equal(needsAttention({ ...row, emailStatus: "unknown" }), true);
  assert.equal(needsAttention({ ...row, smsStatus: ["pending", "sending", "disabled"] }), false);
  assert.equal(needsAttention({ ...row, emailStatus: "simulated" }), false);
});

test("only inquiry readers receive a private, capped delivery summary without personal data", async (t) => {
  Object.assign(process.env, { HB_LOCAL_PREVIEW: "1", NODE_ENV: "test", HB_LOCAL_ROLE: "editor" });
  delete process.env.VERCEL;
  const host = "127.0.0.1:3210";
  const request = new Request(`http://${host}/api/admin/inquiries/health`, { headers: { host } });
  const list = t.mock.method(LocalLeads.prototype, "list", async () => ({
    records: Array.from({ length: 26 }, (_, i) => ({
      id: "private-id",
      email: "example@example.test",
      message: "private message",
      emailStatus: i === 25 ? "failed" : "simulated",
      smsStatus: ["disabled", "disabled", "disabled"],
    })),
  }));
  const denied = await GET(request);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("Cache-Control"), "private, no-store");
  assert.equal(list.mock.callCount(), 0);
  process.env.HB_LOCAL_ROLE = "reader";
  const allowed = await GET(request);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(await allowed.json(), {
    sample: 25,
    attention: 0,
    counts: {
      gmail: { simulated: 25 },
      hubspot: { missing: 25 },
      posthog: { missing: 25 },
      twilio: { disabled: 75 },
    },
  });
});
