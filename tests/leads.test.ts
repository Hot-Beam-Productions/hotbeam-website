import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import worker from "../worker-mail/index.mjs";
import { inquiryMailbox } from "../src/lib/leads-types";
import data from "../src/data/data.json";
import { GET as admin } from "../src/app/api/admin/inquiries/route";
import { GET as maintenance } from "../src/app/api/cron/inquiries/route";
import { POST as inquire } from "../src/app/api/inquiries/route";
import { POST as visit } from "../src/app/api/visits/route";
import { newRecord, parseInquiry, visitSchema } from "../src/lib/leads-core";
import { claimJobs, dispatch, mailContent } from "../src/lib/leads-delivery";
import { LocalLeads, inbox } from "../src/lib/leads-storage";
import type { InquiryResponse } from "../src/lib/leads-types";

// These tests use synthetic inputs, temporary preview directories and fake
// provider responses. No network or production credentials are needed.
Object.assign(process.env, {
  HB_LOCAL_PREVIEW: "1",
  NODE_ENV: "test",
  HB_LOCAL_ROLE: "reader",
  HB_CAMPAIGNS: "summer-show",
  RESEND_API_KEY: "fake",
  RESEND_READ_KEY: "fake",
  HB_FROM_EMAIL: "test@hotbeamproductions.com",
  TWILIO_ACCOUNT_SID: "AC" + "0".repeat(32),
  TWILIO_AUTH_TOKEN: "fake",
  TWILIO_FROM: "+12025550100",
  HB_SMS_ENABLED: "true",
  HB_SMS_DANIEL: "+12025550101",
  HB_SMS_BEAU: "+12025550102",
  HB_SMS_CAMDAN: "+12025550103",
  CRON_SECRET: "test-only",
});
delete process.env.VERCEL;

const now = new Date("2024-02-29T12:00:00.000Z");
const payload = {
  id: randomUUID(),
  name: "Test Planner",
  email: "planner@example.test",
  type: "production",
  eventType: "Corporate Events",
  gearNeeds: ["Video", "Lighting"],
  message: "Please quote a video wall.",
  source: "organic",
  landingPage: "/corporate-events",
  campaign: "summer-show",
};
const sample = parseInquiry(payload)!.submission;
test("the public address and both mail services use the shared Gmail alias", () => {
  assert.equal(inquiryMailbox, "contact@hotbeamproductions.com");
  assert.equal(data.brand.email, inquiryMailbox);
  for (const dir of ["worker", "worker-mail"]) {
    const config = readFileSync(join(process.cwd(), dir, "wrangler.toml"), "utf8");
    assert.ok(config.includes(`destination_address = "${inquiryMailbox}"`));
  }
});
test("signed alerts use the shared inbox, the visitor's reply address and no SMS", async (t) => {
  const secret = randomUUID();
  process.env.HB_MAIL_SECRET = secret;
  t.after(() => { delete process.env.HB_MAIL_SECRET; });
  const messages: { to: string; replyTo: string; text: string }[] = [];
  const record = newRecord(sample, now, false, false);
  record.deliveries = claimJobs(record.deliveries, now);
  const result = await dispatch(record, now, async (url, init) => {
    const req = new Request(url, init);
    req.headers.set("Content-Length", String(Buffer.byteLength(String(init?.body))));
    return worker.fetch(req, {
      HB_MAIL_SECRET: secret,
      EMAIL: { async send(message: typeof messages[number]) {
        messages.push(message);
        return { messageId: "local-receipt" };
      } },
    });
  });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, inquiryMailbox);
  assert.equal(messages[0].replyTo, sample.email);
  assert.ok(messages[0].text.includes(sample.message));
  assert.deepEqual(result.map((item) => item.status), ["sent", "disabled", "disabled", "disabled"]);
  assert.equal(result[0].retryAt, undefined);
});
test("conference and campus leads retain their landing page without query data", () => {
  for (const page of ["/conference-av", "/college-concerts"]) {
    const lead = parseInquiry({ ...payload, source: "ai", landingPage: page + "?utm_source=chatgpt.com" });
    assert.equal(lead?.submission.source, "ai");
    assert.equal(lead?.submission.landingPage, page);
  }
});
const host = "127.0.0.1:3010";
const origin = "http://" + host;
const post = (body: object) =>
  new Request(origin, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { host, origin, "Content-Type": "application/json" },
  });
const get = (params = "", auth = "") =>
  new Request(origin + "/" + params, { headers: { host, authorization: auth } });

async function temporary() {
  const dir = join(process.cwd(), ".hotbeam");
  await mkdir(dir, { recursive: true });
  return mkdtemp(join(dir, "test-leads-"));
}

test("submit, duplicate tap, failed validation, spam, visit deduplication and access controls", async () => {
  const root = process.cwd();
  const path = await temporary();
  try {
    process.chdir(path);
    const tag = {
      id: randomUUID(),
      source: payload.source,
      landingPage: payload.landingPage,
      campaign: payload.campaign,
    };
    const results = await Promise.all([
      visit(post(tag)),
      visit(post(tag)),
      inquire(post(payload)),
      inquire(post(payload)),
    ]);
    assert.deepEqual(
      results.map((r) => r.status),
      [200, 200, 200, 200],
    );
    assert.equal((await inquire(post({ ...payload, message: "A revised brief" }))).status, 409);
    assert.equal((await inquire(post({ ...payload, id: randomUUID(), companyWebsite: "spam" }))).status, 200);
    assert.equal((await inquire(post({ ...payload, id: randomUUID(), message: "" }))).status, 400);
    assert.equal((await inquire(post({ ...payload, id: randomUUID(), email: "invalid" }))).status, 400);
    assert.equal((await inquire(post({ message: "a".repeat(32500) }))).status, 413);
    assert.equal(
      (
        await inquire(
          new Request(origin, { method: "POST", headers: { host, origin: "https://unrelated.example" } }),
        )
      ).status,
      403,
    );

    const response = await admin(get());
    assert.match(response.headers.get("Cache-Control")!, /no-store/);
    const data: InquiryResponse = await response.json();
    assert.equal(data.local, true);
    assert.equal(data.records.length, 1);
    assert.equal(data.report.inquiries, 1);
    assert.equal(data.report.visits, 1);
    assert.equal(data.report.byType.production, 1);
    assert.equal(data.report.corporateInquiries, 1);
    assert.equal(data.records[0].emailStatus, "simulated");
    assert.deepEqual(data.records[0].smsStatus, Array(3).fill("simulated"));
    assert.deepEqual(data.report.byLandingPage, [{ label: "/corporate-events", visits: 1, inquiries: 1 }]);
    assert.deepEqual(data.report.byCampaign, [{ label: "summer-show", visits: 1, inquiries: 1 }]);
    assert.doesNotMatch(JSON.stringify(data.report), /planner|video wall|example.test/i);
    assert.equal((await admin(get("?cursor=bad"))).status, 400);
    assert.equal((await admin(get("?days=300"))).status, 400);
    process.env.HB_LOCAL_ROLE = "editor";
    assert.equal((await admin(get())).status, 403);
    assert.equal((await admin(get("?id=" + payload.id))).status, 403);
    assert.equal((await maintenance(get())).status, 403);
    assert.equal((await maintenance(get("", "Bearer test-only"))).status, 200);
  } finally {
    process.env.HB_LOCAL_ROLE = "reader";
    process.chdir(root);
    await rm(path, { recursive: true, force: true });
  }
});

test("attribution admits public paths and approved labels, strips tracking secrets and private data", () => {
  const clean = visitSchema.parse({
    id: payload.id,
    landingPage: "/work/crew-story?email=person@example.test",
    source: "ai",
    campaign: "summer-show",
    message: payload.message,
    email: payload.email,
    private: "extra",
  });
  assert.deepEqual(clean, {
    id: payload.id,
    landingPage: "/work/crew-story",
    campaign: "summer-show",
    source: "ai",
  });
  const unknown = visitSchema.parse({
    id: payload.id,
    landingPage: "/admin/inquiries",
    source: "guessed",
    campaign: "private-client",
  });
  assert.deepEqual(unknown, { id: payload.id, landingPage: "unknown", source: "direct", campaign: "" });
  assert.equal(parseInquiry({ ...payload, id: "../invalid" }), null);
  assert.equal(parseInquiry({ ...payload, name: "Bad\r\nheader" }), null);
});

test("older forms keep product context without storing the challenge", () => {
  const old = {
    name: payload.name,
    email: payload.email,
    sourceItem: "Unity Elite 40 Pro FB4 IP65",
    message: "Two units",
    turnstileToken: "example",
  };
  const mapped = parseInquiry(old)!;
  assert.equal(mapped.action, "contact_form");
  assert.equal(mapped.submission.id, parseInquiry(old)?.submission.id);
  assert.equal(mapped.submission.type, "rental");
  assert.ok(!("turnstileToken" in mapped.submission));
  const email = mailContent(mapped.submission);
  assert.deepEqual(email.to, [inquiryMailbox]);
  assert.equal(email.reply_to, payload.email);
  assert.match(email.subject, /Unity Elite 40 Pro FB4 IP65/);
  assert.match(email.text, /Unity Elite 40 Pro FB4 IP65/);
  assert.equal(
    parseInquiry({
      id: randomUUID(),
      type: "general",
      message: "Hello",
      email: payload.email,
      name: payload.name,
    })?.submission.type,
    "general",
  );
});

test("history expires at 24 calendar months, prunes only expired files and keeps analytics windows separate", async () => {
  const path = await temporary();
  try {
    const db = new LocalLeads(path);
    await db.accept(sample, now);
    const newer = { ...sample, id: randomUUID() };
    await db.accept(newer, new Date("2026-01-10T09:30:00Z"));
    const before = await db.list(30, "", new Date("2026-02-28T11:59:59.999Z"));
    assert.equal(before.records.length, 2);
    assert.equal(before.report.inquiries, 0);
    assert.equal(before.records[1].expiresAt, "2026-02-28T12:00:00.000Z");
    const after = await db.list(60, "", new Date("2026-02-28T12:00:00.000Z"));
    assert.equal(after.records.length, 1);
    assert.equal(after.report.inquiries, 1);
    assert.deepEqual(await readdir(join(path, inbox)), [newer.id + ".json"]);
  } finally {
    await rm(path, { recursive: true, force: true });
  }
});

test("pagination never skips requests sharing the same timestamp", async () => {
  const path = await temporary();
  try {
    const db = new LocalLeads(path);
    await Promise.all(Array.from({ length: 101 }, () => db.accept({ ...sample, id: randomUUID() }, now)));
    const page = await db.list(90, "", now);
    assert.equal(page.records.length, 100);
    const next = await db.list(90, page.nextCursor!, now);
    assert.equal(next.records.length, 1);
    assert.equal(next.nextCursor, null);
    assert.equal(next.report.inquiries, 101);
    assert.equal(new Set([...page.records, ...next.records].map((r) => r.id)).size, 101);
  } finally {
    await rm(path, { recursive: true, force: true });
  }
});

test("live email alone never schedules a text, even on retry", async () => {
  const entry = newRecord(sample, now, false);
  const calls: string[] = [];
  const fake: typeof fetch = async (url) => {
    calls.push(String(url));
    return calls.length === 1 ? Response.json({}, { status: 429 }) : Response.json({ id: "mail-id" });
  };
  for (const time of [now, new Date(now.getTime() + 60_000)]) {
    entry.deliveries = claimJobs(entry.deliveries, time);
    entry.deliveries = await dispatch(entry, time, fake);
    assert.deepEqual(entry.deliveries.slice(1), Array(3).fill({ status: "disabled", attempts: 0 }));
  }
  assert.equal(entry.deliveries[0].status, "sent");
  assert.deepEqual(calls, Array(2).fill("https://api.resend.com/emails"));
});

test("a rejected text retries independently, provider acceptance differs from confirmed delivery", async () => {
  const entry = newRecord(sample, now, false, true);
  entry.deliveries = claimJobs(entry.deliveries, now);
  const calls: string[] = [];
  const fake: typeof fetch = async (url, opts) => {
    if (String(url).includes("resend.com")) {
      calls.push("mail");
      assert.equal(new Headers(opts?.headers).get("Idempotency-Key"), "inquiry/" + entry.id);
      return Response.json({ id: "mail-id" });
    }
    const fields = opts?.body as URLSearchParams;
    assert.doesNotMatch(fields.get("Body")!, /planner|wall|example.test/i);
    assert.ok(fields.get("Body")!.includes(inquiryMailbox));
    assert.match(fields.get("Body")!, /Reply STOP to unsubscribe/);
    assert.ok(fields.get("Body")!.length <= 160);
    const target = fields.get("To")!;
    calls.push(target);
    if (target.endsWith("102") && calls.length < 5) return Response.json({}, { status: 429 });
    return Response.json({ sid: target, status: "queued" });
  };
  entry.deliveries = await dispatch(entry, now, fake);
  assert.deepEqual(
    entry.deliveries.map((j) => j.status),
    ["sent", "sent", "failed", "sent"],
  );
  assert.equal(calls.length, 4);
  const retry = new Date(now.getTime() + 60_000);
  entry.deliveries = claimJobs(entry.deliveries, retry);
  entry.deliveries = await dispatch(entry, retry, fake);
  assert.equal(calls.length, 5);
  assert.equal(calls[4], process.env.HB_SMS_BEAU);
  assert.equal(entry.deliveries[2].status, "sent");
  const poll = new Date(now.getTime() + 3_700_000);
  entry.deliveries = await dispatch(entry, poll, async (url, opts) => {
    assert.equal(opts?.method, undefined);
    const path = decodeURIComponent(String(url));
    const id = path.split("/").pop()!.replace(".json", "");
    return Response.json(
      id === "mail-id"
        ? { id, last_event: "delivered" }
        : { sid: id, status: id.endsWith("103") ? "undelivered" : "delivered" },
    );
  });
  assert.deepEqual(
    entry.deliveries.map((j) => j.status),
    ["delivered", "delivered", "delivered", "failed"],
  );
});

test("missing receipts are flagged instead of sending a second alert", async () => {
  const entry = newRecord(sample, now, false, true);
  const due = now.toISOString();
  entry.deliveries = [undefined, "", " ", undefined].map((providerId) => ({
    status: "sent", attempts: 1, providerId, retryAt: due,
  }));
  let calls = 0;
  const results = await dispatch(entry, now, async () => {
    calls++;
    return Response.json({});
  });
  assert.equal(calls, 0);
  assert.ok(results.every((job) => job.status === "unknown" && !job.retryAt));
});

test("Twilio uses the restricted key, honors permanent failures and stops queued sends when disabled", async (t) => {
  const keyId = "SK" + "5".repeat(32);
  process.env.TWILIO_API_KEY_SID = keyId;
  process.env.TWILIO_API_KEY_SECRET = "mock-key";
  t.after(() => {
    delete process.env.TWILIO_API_KEY_SID;
    delete process.env.TWILIO_API_KEY_SECRET;
    process.env.HB_SMS_ENABLED = "true";
  });
  const entry = newRecord(sample, now, false, true);
  entry.deliveries = claimJobs(entry.deliveries, now);
  const calls: string[] = [];
  const results = await dispatch(entry, now, async (url, opts) => {
    if (String(url).includes("resend.com")) return Response.json({ id: "mail-id" });
    calls.push(String(url));
    assert.ok(String(url).includes("/Accounts/" + process.env.TWILIO_ACCOUNT_SID + "/"));
    const auth = new Headers(opts?.headers).get("Authorization");
    assert.equal(auth, "Basic " + Buffer.from(keyId + ":mock-key").toString("base64"));
    return Response.json({ code: 21610 }, { status: 400 });
  });
  assert.equal(calls.length, 3);
  assert.ok(results.slice(1).every(job => job.status === "failed" && !job.retryAt));
  process.env.HB_SMS_ENABLED = "false";
  const disabled = await dispatch(entry, now, async () => {
    calls.push("email");
    return Response.json({ id: "mail-id" });
  });
  assert.equal(calls.length, 4);
  assert.ok(disabled.slice(1).every(job => job.status === "disabled"));
});

test("an uncertain send or expired lease is held for review without duplicating an alert", async () => {
  const entry = newRecord(sample, now, false, true);
  entry.deliveries = claimJobs(entry.deliveries, now);
  const interrupted = claimJobs(entry.deliveries, now);
  assert.ok(interrupted.every((v) => v.status === "unknown"));
  entry.deliveries = await dispatch(entry, now, async () => {
    throw Error("timeout");
  });
  assert.ok(entry.deliveries.every((v) => v.status === "unknown"));
  const calls = new Set();
  await dispatch(entry, now, async (url) => {
    calls.add(url);
    return new Response();
  });
  assert.equal(calls.size, 0);
});

test("live adapter commits one private request and one counter update per ID, with delivery disabled by default", async () => {
  const { LiveLeads } = await import("../src/lib/leads-storage");
  const writes = new Map<string, Record<string, unknown>>();
  const tx = {
    get: async (key: string) => ({ data: () => writes.get(key), exists: writes.has(key) }),
    create: (key: string, data: Record<string, unknown>) => {
      assert.ok(!writes.has(key));
      writes.set(key, data);
    },
    set: (key: string, data: Record<string, unknown>) => writes.set(key, data),
  };
  let transactions = 0;
  const mockDb = {
    collection: (name: string) => ({ doc: (id: string) => name + "/" + id }),
    runTransaction: async (fn: (arg: typeof tx) => Promise<boolean>) => {
      transactions++;
      return fn(tx);
    },
  };
  const store = new LiveLeads(mockDb as unknown as import("firebase-admin/firestore").Firestore);
  delete process.env.HB_DELIVERY_MODE;
  assert.equal(await store.accept(sample, now), true);
  assert.equal(transactions, 1);
  const first = [...writes.entries()];
  assert.equal(first.length, 2);
  assert.match(first[0][0], /^hbInquiries\//);
  assert.equal(first[0][1].nextAttempt, null);
  assert.match(first[1][0], /^hbLeadStats\//);
  assert.match(JSON.stringify(first[1][1]), /type:production/);
  assert.doesNotMatch(JSON.stringify(first[1][1]), /Test Planner|wall|example.test|012345/);
  assert.equal(await store.accept(sample, now), false);
  assert.deepEqual([...writes.entries()], first);
  process.env.HB_DELIVERY_MODE = "live";
  try {
    const emailOnlyId = randomUUID();
    for (const flag of [undefined, "false", "1", "true"]) {
      if (flag === undefined) delete process.env.HB_SMS_ENABLED;
      else process.env.HB_SMS_ENABLED = flag;
      const id = flag === undefined ? emailOnlyId : randomUUID();
      await store.accept({ ...sample, id }, now);
      const statuses = writes.get(inbox + "/" + id)?.deliveries as { status: string }[];
      assert.equal(statuses[0].status, "pending");
      assert.deepEqual(
        statuses.slice(1).map((job) => job.status),
        Array(3).fill(flag === "true" ? "pending" : "disabled"),
      );
    }
    assert.equal(await store.accept({ ...sample, id: emailOnlyId }, now), false);
    const original = writes.get(inbox + "/" + emailOnlyId)?.deliveries as { status: string }[];
    assert.equal(original[1].status, "disabled");
    assert.equal(writes.get(inbox + "/" + sample.id)?.nextAttempt, null);
  } finally {
    delete process.env.HB_SMS_ENABLED;
    delete process.env.HB_DELIVERY_MODE;
  }
});

test("server checks Turnstile hostname, action and success", async () => {
  const { verifyChallenge } = await import("../src/lib/leads-http");
  process.env.HB_LOCAL_PREVIEW = "0";
  process.env.HB_PUBLIC_ORIGIN = "https://forms.example.test";
  process.env.TURNSTILE_SECRET_KEY = "test-secret";
  const original = global.fetch;
  try {
    const data = { success: true, hostname: "forms.example.test", action: "contact" };
    global.fetch = async () => Response.json(data);
    assert.equal(await verifyChallenge("", "contact"), false);
    assert.equal(await verifyChallenge("fake", "contact"), true);
    assert.equal(await verifyChallenge("fake", "contact_form"), false);
    data.hostname = "unrelated.example";
    assert.equal(await verifyChallenge("fake", "contact"), false);
    data.hostname = "forms.example.test";
    data.success = false;
    assert.equal(await verifyChallenge("fake", "contact"), false);
  } finally {
    global.fetch = original;
    process.env.HB_LOCAL_PREVIEW = "1";
  }
});
