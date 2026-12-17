import { createHmac, randomUUID } from "node:crypto";
import type { Firestore } from "@google-cloud/firestore";
import { day, type Delivery, type RecordData } from "./leads-core";
import { inbox } from "./leads-storage";
import { syncIntegrations } from "./lead-integrations";
import { inquiryMailbox as mailbox, type Submission } from "./leads-types";

const minute = 60_000;
const maxAttempts = 5;
const smsKeys = ["HB_SMS_DANIEL", "HB_SMS_BEAU", "HB_SMS_CAMDAN"];

export function mailContent(record: Submission) {
  const item = record.type === "rental" ? record.sourceItem : record.eventType;
  const label = { production: "Production", rental: "Rental", general: "General" }[record.type];
  const fields = [
    ["Name", record.name],
    ["Email", record.email],
    ["Phone", record.phone],
    ["Event", record.eventType],
    ["Date", record.eventDate],
    ["Location", record.venue],
    ["Services", record.gearNeeds.join(", ")],
    ["Equipment", record.sourceItem],
    ["Source", record.source],
    ["Entry page", record.landingPage],
    ["Campaign", record.campaign],
    ["Reference", record.id],
  ];
  return {
    to: [mailbox],
    reply_to: record.email,
    subject: [label + " inquiry", item, record.name].filter(Boolean).join(" — "),
    text:
      fields
        .filter(([, value]) => value)
        .map(([key, value]) => key + ": " + value)
        .join("\n") +
      "\n\n" +
      record.message,
  };
}

function providerRequest(
  record: RecordData,
  index: number,
  receipt?: string,
): (RequestInit & { url: string }) | undefined {
  const env = process.env;
  if (index === 0) {
    if (env.HB_MAIL_SECRET) {
      if (receipt || env.HB_MAIL_SECRET.length < 32) return;
      const body = JSON.stringify(mailContent(record));
      const time = String(Date.now());
      return {
        url: "https://hotbeam-inquiry-mail.hot-beam-productions.workers.dev/inquiry",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-HB-Time": time,
          "X-HB-Signature": createHmac("sha256", env.HB_MAIL_SECRET).update(time + "." + body).digest("hex"),
        },
        body,
      };
    }
    const key = receipt ? env.RESEND_READ_KEY || env.RESEND_API_KEY : env.RESEND_API_KEY;
    if (
      !key ||
      !env.HB_FROM_EMAIL ||
      !/^[\w.+-]+@([\w-]+\.)*hotbeamproductions\.com$/i.test(env.HB_FROM_EMAIL)
    )
      return;
    const url = "https://api.resend.com/emails";
    const authorization = "Bearer " + key;
    return receipt
      ? { url: url + "/" + encodeURIComponent(receipt), headers: { authorization } }
      : {
          url,
          method: "POST",
          headers: {
            authorization,
            "Content-Type": "application/json",
            "Idempotency-Key": "inquiry/" + record.id,
          },
          body: JSON.stringify({ ...mailContent(record), from: env.HB_FROM_EMAIL }),
        };
  }
  const sid = env.TWILIO_ACCOUNT_SID?.trim();
  const keyId = env.TWILIO_API_KEY_SID?.trim();
  const keySecret = env.TWILIO_API_KEY_SECRET?.trim();
  // Keep the account in the URL even when using a messaging-only API key.
  if ((keyId || keySecret) && (!keyId || !/^SK[0-9a-f]{32}$/i.test(keyId) || !keySecret)) return;
  const token = keySecret || env.TWILIO_AUTH_TOKEN;
  const sender = env.TWILIO_FROM?.trim();
  if (!sid || !/^AC[0-9a-f]{32}$/i.test(sid) || !token) return;
  const url = "https://api.twilio.com/2010-04-01/Accounts/" + sid + "/Messages";
  const authorization = "Basic " + Buffer.from((keyId || sid) + ":" + token).toString("base64");
  if (receipt) return { url: url + "/" + encodeURIComponent(receipt) + ".json", headers: { authorization } };
  const numbers = smsKeys.map((k) => env[k]?.trim());
  const recipient = numbers[index - 1];
  const valid = /^\+[1-9]\d{7,14}$/;
  if (
    !sender ||
    !valid.test(sender) ||
    !recipient ||
    sender === recipient ||
    !valid.test(recipient) ||
    numbers.indexOf(recipient) !== numbers.lastIndexOf(recipient)
  )
    return;
  return {
    url: url + ".json",
    method: "POST",
    headers: { authorization, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      To: recipient,
      From: sender,
      Body: `Hot Beam Productions received a new ${record.type} inquiry (${record.id.slice(0, 8)}). Check ${mailbox} or admin. Reply STOP to unsubscribe.`,
    }),
  };
}

const rejectedStatuses = new Set([
  "bounced",
  "failed",
  "undelivered",
  "canceled",
  "suppressed",
  "complained",
]);
const confirmedStatuses = new Set(["delivered", "opened", "clicked", "read"]);
const at = (now: Date, minutes: number) => new Date(now.getTime() + minutes * minute).toISOString();

async function attempt(record: RecordData, index: number, now: Date, send: typeof fetch): Promise<Delivery> {
  const job = record.deliveries[index];
  const poll = job.status === "sent";
  const attempts = job.attempts;
  // A damaged receipt must never turn a delivery check into a second POST.
  if (poll && !job.providerId?.trim()) return { status: "unknown", attempts };
  // Turning off staff texts also stops queued retries. Never resend a receipt check.
  if (index > 0 && !poll && process.env.HB_SMS_ENABLED !== "true") return { status: "disabled", attempts };
  const nextPoll = now.getTime() < Date.parse(record.submittedAt) + day * 3;
  const failed = (): Delivery =>
    attempts < maxAttempts
      ? { status: "failed", attempts, retryAt: at(now, [1, 5, 30, 120][attempts - 1]) }
      : { status: "failed", attempts };
  const accepted = (providerId: string): Delivery => ({
    status: "sent",
    attempts,
    providerId,
    ...(nextPoll && (index !== 0 || !process.env.HB_MAIL_SECRET) ? { retryAt: at(now, 60) } : {}),
  });
  const config = providerRequest(record, index, poll ? job.providerId : undefined);
  if (!config) return poll ? accepted(job.providerId!) : failed();
  try {
    const { url, ...options } = config;
    const res = await send(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) {
      if (poll) return accepted(job.providerId!);
      // A request timeout or ambiguous provider error may have sent a text.
      if (res.status >= 500 || res.status === 408) return { status: "unknown", attempts };
      // Opt-outs and other permanent SMS rejections must never be retried.
      if (index > 0 && res.status !== 429) return { status: "failed", attempts };
      return failed();
    }
    const data = await res.json();
    const providerId = index ? data.sid : data.id;
    const state = index ? data.status : data.last_event;
    if (typeof providerId !== "string" || !providerId || (poll && providerId !== job.providerId)) {
      return poll ? accepted(job.providerId!) : { status: "unknown", attempts };
    }
    if (confirmedStatuses.has(state)) return { status: "delivered", providerId, attempts };
    if (rejectedStatuses.has(state)) return { status: "failed", attempts, providerId };
    return accepted(providerId);
  } catch {
    return poll ? accepted(job.providerId!) : { status: "unknown", attempts };
  }
}

function ready(job: Delivery, now: string) {
  return job.status === "pending" || !!(job.retryAt && job.retryAt <= now);
}

// Sending is claimed before calling a provider. A crashed send without a
// receipt must be reconciled manually rather than duplicating a staff alert.
export function claimJobs(deliveries: Delivery[], now: Date): Delivery[] {
  return deliveries.map((job) => {
    if (job.status === "sending") return { status: "unknown", attempts: job.attempts };
    if (job.status !== "sent" && ready(job, now.toISOString()))
      return { status: "sending", attempts: job.attempts + 1 };
    return job;
  });
}

export async function dispatch(record: RecordData, now: Date, send = fetch): Promise<Delivery[]> {
  return Promise.all(
    record.deliveries.map((job, i) =>
      job.status === "sending" || (job.status === "sent" && ready(job, now.toISOString()))
        ? attempt(record, i, now, send)
        : job,
    ),
  );
}

export async function deliver(db: Firestore, id: string, send = fetch) {
  if (process.env.HB_DELIVERY_MODE !== "live") return;
  const ref = db.collection(inbox).doc(id);
  const lease = randomUUID();
  const now = new Date();
  const record = await db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data() as RecordData | undefined;
    if (
      !data ||
      data.expiresAt <= now.toISOString() ||
      !data.nextAttempt ||
      data.nextAttempt > now.toISOString()
    )
      return;
    const deliveries = claimJobs(data.deliveries, now);
    tx.update(ref, { lease, deliveries, nextAttempt: at(now, 2) });
    return { ...data, deliveries };
  });
  if (!record) return;
  const [deliveries, integrations] = await Promise.all([
    dispatch(record, now, send),
    syncIntegrations(record, now, send),
  ]);
  const nextAttempt =
    [...deliveries, ...Object.values(integrations)]
      .map((v) => v.retryAt)
      .filter(Boolean)
      .sort()[0] ?? null;
  await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).data()?.lease === lease)
      tx.update(ref, { deliveries, nextAttempt, ...(record.integrations && { integrations }) });
  });
}
