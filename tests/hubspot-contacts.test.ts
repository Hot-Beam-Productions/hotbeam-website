import assert from "node:assert/strict";
import { test } from "node:test";
import { hubspotContact } from "../src/lib/hubspot-contacts";
import type { Submission } from "../src/lib/leads-types";

const config = { token: "test-only", portalId: "1234" };
const info = { portalId: 1234 };
const accountInfo = "https://api.hubapi.com/account-info/v3/details";
const contacts = "https://api.hubapi.com/crm/v3/objects/contacts";
const record: Submission = {
  id: "test-reference",
  name: "Alice Van Dyke",
  email: "Alice@example.test",
  phone: "+12025550123",
  type: "production",
  message: "Private brief",
  venue: "Private venue",
  gearNeeds: ["Audio"],
  eventType: "Concert",
  eventDate: "",
  sourceItem: "",
  source: "organic",
  campaign: "",
  landingPage: "/",
};
const email = record.email.toLowerCase();
const absent = { total: 0, results: [] };
const found = { total: 1, results: [{ id: "8", properties: { email: record.email } }] };

// Every call uses a local fake. Capture assertions outside the provider's fetch error handler.
async function run(replies: unknown[], submission = record, settings = config) {
  const requests: Request[] = [];
  const signals: (AbortSignal | null | undefined)[] = [];
  const status = await hubspotContact(submission, settings, async (url, init) => {
    signals.push(init?.signal);
    requests.push(new Request(url, init));
    const reply = replies[requests.length - 1];
    if (reply instanceof Error) throw reply;
    if (reply instanceof Response) return reply;
    if (typeof reply === "number") return new Response(null, { status: reply });
    return Response.json(reply);
  });
  assert.equal(requests.length, replies.length);
  assert.equal(new Set(signals).size, requests.length ? 1 : 0);
  for (const [index, req] of requests.entries()) {
    assert(signals[index] instanceof AbortSignal);
    assert.equal(req.method, index ? "POST" : "GET");
    assert.equal(req.redirect, "error");
    assert.equal(req.cache, "no-store");
    assert.equal(req.headers.get("Authorization"), "Bearer " + settings.token);
    assert.equal(req.url, index === 0 ? accountInfo : index === 2 ? contacts : contacts + "/search");
    if (index === 0) assert.equal(req.body, null);
    if (index === 1 || index === 3)
      assert.deepEqual(await req.json(), {
        filterGroups: [{ filters: [{ propertyName: "email", operator: "EQ", value: email }] }],
        properties: ["email"],
        limit: 1,
      });
  }
  return { status, created: await requests[2]?.json() };
}

test("HubSpot rejects a mismatched portal or invalid credentials before sharing inquiry data", async () => {
  for (const invalid of [{ portalId: 1235 }, { portalId: [1234] }, {}, 401, 403])
    assert.equal((await run([invalid])).status, "failed");
  assert.equal((await run([], record, { ...config, token: "" })).status, "failed");
  assert.equal((await run([], record, { ...config, portalId: "0" })).status, "failed");
});

test("HubSpot sends only the approved contact fields for an exact miss", async () => {
  const accepted = () => Response.json({ id: "8" }, { status: 201 });
  assert.deepEqual(await run([info, absent, accepted()]), {
    status: "ok",
    created: { properties: { email, firstname: "Alice", lastname: "Van Dyke", phone: record.phone } },
  });
  const single = { ...record, name: "Alice", phone: " " };
  assert.deepEqual(await run([{ portalId: config.portalId }, absent, accepted()], single), {
    status: "ok",
    created: { properties: { email, firstname: "Alice" } },
  });
});

test("HubSpot never overwrites known contacts or treats an ambiguous lookup as a miss", async () => {
  assert.equal((await run([info, found])).status, "ok");
  for (const result of [
    {},
    { total: 1, results: [] },
    { total: 0, results: found.results },
    { total: 1, results: [{ properties: { email: "other@example.test" } }] },
    400,
    403,
  ]) {
    assert.equal((await run([info, result])).status, "failed");
  }
});

test("HubSpot reconciles duplicate creates and retries only transient errors or uncertain results", async () => {
  assert.equal((await run([info, absent, 409, found])).status, "ok");
  assert.equal((await run([info, absent, 409, absent])).status, "retry");
  assert.equal((await run([info, absent, 400])).status, "failed");
  for (const responses of [[429], [info, 503], [info, absent, 423], [info, absent, Error("timeout")]]) {
    assert.equal((await run(responses)).status, "retry");
  }
});
