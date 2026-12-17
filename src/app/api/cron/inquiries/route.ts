import { timingSafeEqual } from "node:crypto";
import { getDb, isLocal } from "@/lib/hb-server";
import { day } from "@/lib/leads-core";
import { deliver } from "@/lib/leads-delivery";
import { error, json, store } from "@/lib/leads-http";
import { inbox } from "@/lib/leads-storage";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from("Bearer " + secret);
  const auth = Buffer.from(request.headers.get("authorization") || "");
  if (!secret || expected.length !== auth.length || !timingSafeEqual(expected, auth))
    return error("Access denied.", 403);
  try {
    const time = new Date();
    if (isLocal()) {
      // Access also sweeps expired local fixtures.
      await store().list(30, "", time);
      return json({ local: true });
    }

    const db = getDb();
    const now = time.toISOString();
    const cutoff = new Date(time.getTime() - 91 * day).toISOString().slice(0, 10);
    const expired = await Promise.all(
      [inbox, "hbVisits", "hbRateLimits", "hbLeadStats"].map(async (collection) => {
        const daily = collection === "hbLeadStats";
        const query = db
          .collection(collection)
          .where(daily ? "date" : "expiresAt", "<=", daily ? cutoff : now);
        let removed = 0;
        while (true) {
          const entries = await query.limit(400).select().get();
          if (entries.empty) break;
          const batch = db.batch();
          entries.docs.forEach((doc) => batch.delete(doc.ref));
          await batch.commit();
          removed += entries.size;
          if (entries.size < 400) break;
        }
        return removed;
      }),
    );
    const due = await db
      .collection(inbox)
      .where("nextAttempt", ">=", "0")
      .where("nextAttempt", "<=", now)
      .orderBy("nextAttempt")
      .limit(20)
      .select()
      .get();
    for (let i = 0; i < due.size; i += 5) {
      await Promise.all(due.docs.slice(i, i + 5).map((doc) => deliver(db, doc.id)));
    }
    return json({ processed: due.size, removed: expired.reduce((n, v) => n + v, 0) });
  } catch {
    return error("Inquiry maintenance failed.", 503);
  }
}
