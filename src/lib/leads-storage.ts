import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { FieldValue, type Firestore, type Transaction } from "@google-cloud/firestore";
import { integrationsFor } from "./lead-integrations";
import {
  counterKeys,
  day,
  newRecord,
  historyRecord,
  matchesRequest,
  SubmissionConflict,
  summarize,
  type RecordData,
} from "./leads-core";
import type { Attribution, InquiryResponse, Submission } from "./leads-types";

export const inbox = "hbInquiries";
type Visit = Attribution & { id: string };
const sortKey = (row: RecordData) => row.submittedAt + ":" + row.id;
export const validCursor = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z:[a-f0-9-]{36}$/i;

function count(tx: Transaction, db: Firestore, event: Attribution, now: Date, request?: Submission) {
  const date = now.toISOString().slice(0, 10);
  // Spread traffic across small daily buckets. Only counters enter the reports.
  const bucket = createHash("sha256").update(event.landingPage).digest("hex")[0];
  const totals = Object.fromEntries(
    counterKeys(event, request).map((label) => [label, FieldValue.increment(1)]),
  );
  tx.set(
    db.collection("hbLeadStats").doc(date + "-" + bucket),
    {
      date,
      [request ? "inquiries" : "visits"]: totals,
    },
    { merge: true },
  );
}

function history(rows: RecordData[], now: Date, cursor: string) {
  const active = rows.filter(
    (row) => row.expiresAt > now.toISOString() && (!cursor || sortKey(row) < cursor),
  );
  active.sort((a, b) => (sortKey(a) === sortKey(b) ? 0 : sortKey(a) > sortKey(b) ? -1 : 1));
  return {
    records: active.slice(0, 100).map(historyRecord),
    nextCursor: active.length > 100 ? sortKey(active[99]) : null,
  };
}

function since(days: number, now: Date) {
  return new Date(now.getTime() - (days - 1) * day).toISOString().slice(0, 10);
}

interface VisitRecord extends Visit {
  submittedAt: string;
  expiresAt: string;
}

// Private preview storage is never a fallback if the live database is unavailable.
export class LocalLeads {
  readonly root: string;

  constructor(root = join(/* turbopackIgnore: true */ process.cwd(), ".hotbeam", "leads")) {
    this.root = root;
  }

  private async create(folder: string, row: RecordData | VisitRecord) {
    const path = join(/* turbopackIgnore: true */ this.root, folder);
    await mkdir(path, { recursive: true, mode: 0o700 });
    const temp = join(/* turbopackIgnore: true */ path, "." + randomUUID());
    await writeFile(temp, JSON.stringify(row), { flag: "wx", mode: 0o600 });
    try {
      await link(temp, join(/* turbopackIgnore: true */ path, row.id + ".json"));
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      if ("type" in row) {
        const saved = JSON.parse(
          await readFile(join(/* turbopackIgnore: true */ path, row.id + ".json"), "utf8"),
        );
        if (!matchesRequest(saved, row)) throw new SubmissionConflict();
      }
      return false;
    } finally {
      await rm(temp, { force: true });
    }
  }

  private async read<T extends RecordData | VisitRecord>(folder: string, now: Date): Promise<T[]> {
    const path = join(/* turbopackIgnore: true */ this.root, folder);
    await mkdir(path, { recursive: true, mode: 0o700 });
    const items: T[] = [];
    for (const name of await readdir(path)) {
      if (!name.endsWith(".json")) continue;
      const file = join(/* turbopackIgnore: true */ path, name);
      try {
        const row = JSON.parse(await readFile(file, "utf8")) as T;
        if (row.expiresAt <= now.toISOString()) await rm(file, { force: true });
        else items.push(row);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      }
    }
    return items;
  }

  accept(data: Submission, now: Date) {
    return this.create(inbox, newRecord(data, now, true));
  }

  visit(data: Visit, now: Date) {
    return this.create("visits", {
      ...data,
      submittedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + day * 91).toISOString(),
    });
  }

  async list(days: number, cursor: string, now: Date): Promise<InquiryResponse> {
    const records = await this.read<RecordData>(inbox, now);
    const visits = await this.read<VisitRecord>("visits", now);
    const from = since(days, now);
    const sample = (entry: Attribution, request?: Submission) =>
      Object.fromEntries(counterKeys(entry, request).map((key) => [key, 1]));
    const batches = [
      ...records.filter((r) => r.submittedAt >= from).map((r) => ({ inquiries: sample(r, r) })),
      ...visits.filter((r) => r.submittedAt >= from).map((r) => ({ visits: sample(r) })),
    ];
    return { ...history(records, now, cursor), report: summarize(days, batches), local: true };
  }

  async report(days: number, now: Date) {
    return (await this.list(days, "", now)).report;
  }
}

export class LiveLeads {
  readonly db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  accept(data: Submission, now: Date, visitId?: string) {
    const db = this.db;
    const ref = db.collection(inbox).doc(data.id);
    const row = newRecord(
      data,
      now,
      process.env.HB_DELIVERY_MODE !== "live",
      process.env.HB_SMS_ENABLED === "true",
    );
    const jobs = integrationsFor(visitId);
    if (jobs) row.integrations = jobs;
    return db.runTransaction(async (tx) => {
      const saved = (await tx.get(ref)).data() as RecordData | undefined;
      if (saved) {
        if (!matchesRequest(saved, data)) throw new SubmissionConflict();
        return false;
      }
      tx.create(ref, { ...row, sortKey: sortKey(row) });
      count(tx, db, data, now, data);
      return true;
    });
  }

  visit(data: Visit, now: Date) {
    const db = this.db;
    const ref = db.collection("hbVisits").doc(data.id);
    return db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return false;
      tx.create(ref, { expiresAt: new Date(now.getTime() + day * 2).toISOString() });
      count(tx, db, data, now);
      return true;
    });
  }

  async report(days: number, now: Date) {
    const stats = await this.db.collection("hbLeadStats").where("date", ">=", since(days, now)).get();
    return summarize(
      days,
      stats.docs.map((d) => d.data()),
    );
  }

  async list(days: number, cursor: string, now: Date): Promise<InquiryResponse> {
    const db = this.db;
    let query = db.collection(inbox).orderBy("sortKey", "desc");
    if (cursor) query = query.startAfter(cursor);
    const [requests, report] = await Promise.all([query.limit(101).get(), this.report(days, now)]);
    const rows = requests.docs.map((result) => result.data() as RecordData);
    return {
      ...history(rows, now, cursor),
      report,
      local: false,
    };
  }

  async allow(key: string, max: number, now: Date) {
    const ref = this.db.collection("hbRateLimits").doc(key);
    return this.db.runTransaction(async (tx) => {
      const doc = await tx.get(ref);
      if ((doc.data()?.count ?? 0) >= max) return false;
      tx.set(ref, { count: FieldValue.increment(1), expiresAt: new Date(now.getTime() + day).toISOString() });
      return true;
    });
  }
}
