import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../src/app/api/admin/reports/route";
import { inquiriesPerHundred, posthogReports } from "../src/lib/inquiry-insights";
import { summarize } from "../src/lib/leads-core";
import { LocalLeads, LiveLeads } from "../src/lib/leads-storage";

test("PostHog reports use a fixed project, only visit and inquiry events, and the selected time range", () => {
  const base = "https://us.posthog.com/project/534";
  for (const path of [null, "https://other.test/project/534", base + "?token=private", base + "/../"]) {
    assert.equal(posthogReports(path, 30).length, 0);
  }
  for (const days of [30, 60, 90]) {
    const links = posthogReports(base, days);
    assert.equal(links.length, 5);
    for (const { url } of links) {
      const [target, query] = url.split("#q=");
      assert.equal(target, base + "/insights/new");
      const { source } = JSON.parse(decodeURIComponent(query));
      assert.equal(source.dateRange.date_from, "-" + days + "d");
      assert.deepEqual(
        source.series.map((s: { event: string }) => s.event),
        source.breakdownFilter ? ["inquiry_received"] : ["visit_started", "inquiry_received"],
      );
    }
  }
  assert.equal(inquiriesPerHundred({ visits: 0, inquiries: 3 }), "—");
  assert.equal(inquiriesPerHundred({ visits: 2000, inquiries: 1 }), "<0.1");
  assert.equal(inquiriesPerHundred({ visits: 40, inquiries: 1 }), "2.5");
  assert.equal(inquiriesPerHundred({ visits: 1, inquiries: 2 }), "200");
});

test("the report route requires an inquiry reader and returns only aggregates for allowed periods", async (t) => {
  Object.assign(process.env, { HB_LOCAL_PREVIEW: "1", NODE_ENV: "test", HB_LOCAL_ROLE: "editor" });
  delete process.env.VERCEL;
  const host = "localhost";
  const request = (days: number) =>
    new Request("http://localhost/api/admin/reports?days=" + days, { headers: { host } });
  const report = summarize(60, [{ visits: { total: 41 }, inquiries: { total: 2 } }]);
  const read = t.mock.method(LocalLeads.prototype, "report", async () => report);
  assert.equal((await GET(request(60))).status, 403);
  process.env.HB_LOCAL_ROLE = "reader";
  assert.equal((await GET(request(365))).status, 400);
  assert.equal(read.mock.callCount(), 0);
  const ok = await GET(request(60));
  assert.equal(ok.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(await ok.json(), { report, posthogUrl: null });
  assert.equal(read.mock.callCount(), 1);
  assert.equal(read.mock.calls[0].arguments[0], 60);
});

test("production dashboard totals only query daily counters and never read the inbox", async () => {
  const db = {
    collection(name: string) {
      assert.equal(name, "hbLeadStats");
      return {
        where(...args: string[]) {
          assert.deepEqual(args, ["date", ">=", "2026-11-18"]);
          return { get: async () => ({ docs: [{ data: () => ({ visits: { total: 3 } }) }] }) };
        },
      };
    },
  };
  const result = await new LiveLeads(db as unknown as LiveLeads["db"]).report(
    30,
    new Date("2026-12-17T06:00:00Z"),
  );
  assert.equal(result.visits, 3);
});
