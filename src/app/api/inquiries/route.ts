import { after } from "next/server";
import { getDb, isLocal } from "@/lib/hb-server";
import { parseInquiry, matchesRequest, SubmissionConflict, type RecordData } from "@/lib/leads-core";
import { deliver } from "@/lib/leads-delivery";
import { error, json, readPost, store, verifyChallenge } from "@/lib/leads-http";
import { inbox } from "@/lib/leads-storage";
import { inquiryMailbox } from "@/lib/leads-types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await readPost(request, "inquiries");
    if (body instanceof Response) return body;
    if (body.companyWebsite) return json({ success: true });
    const parsed = parseInquiry(body);
    if (!parsed) return error("Check your name, email address and message.", 400);
    const { submission, turnstileToken, action } = parsed;
    if (!(await verifyChallenge(turnstileToken, action))) {
      // Turnstile tokens are single-use. A client can safely repeat a request
      // after losing a successful response, without creating another record.
      if (turnstileToken && !isLocal()) {
        const previous = await getDb().collection(inbox).doc(submission.id).get();
        if (matchesRequest(previous.data() as RecordData | undefined, submission))
          return json({ success: true });
      }
      return error("Please complete verification again.", 400);
    }
    const accepted = await store().accept(submission, new Date(), parsed.visitId);
    if (accepted && !isLocal() && process.env.HB_DELIVERY_MODE === "live") {
      after(async () => {
        try {
          await deliver(getDb(), submission.id);
        } catch {
          console.error("Inquiry notification deferred. Check the scheduled delivery job.");
        }
      });
    }
    return json({ success: true });
  } catch (cause) {
    if (cause instanceof SubmissionConflict)
      return error(
        "We already received an earlier version of this request. Please email us any changes.",
        409,
      );
    return error(`We couldn’t confirm receipt. Try again or email ${inquiryMailbox}.`, 503);
  }
}
