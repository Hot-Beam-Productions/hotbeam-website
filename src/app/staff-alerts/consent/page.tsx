import type { Metadata } from "next";
import Link from "next/link";
import { inquiryMailbox } from "@/lib/leads-types";

// Direct link for staff and registration reviewers. No signup form or participant records.
export const metadata: Metadata = {
  title: "Staff inquiry alerts | Verbal consent",
  robots: { index: false, follow: false },
};

export default function StaffConsent() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-lg leading-relaxed sm:px-12 sm:py-16 print:p-0 print:text-base [&_a]:break-words [&_a]:text-[#ad102a] [&_a]:underline [&_h2]:mt-7 [&_h2]:mb-2 [&_h2]:font-bold [&_p+p]:mt-3">
      <header className="mb-6 border-b border-gray-300 pb-5">
        <p className="text-sm font-bold tracking-wider text-[#ad102a] uppercase">Hot Beam Productions</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Staff inquiry alerts</h1>
      </header>
      <p>
        <strong>Verbal consent script.</strong> Ask each authorized staff member individually.
        Share both policies before asking for a decision. Website visitors can’t enroll.
      </p>
      <h2>What the coordinator says</h2>
      <blockquote>
        <p>
          “Hot Beam Productions offers optional texts when someone submits a production, rental or general
          inquiry on our website. Each alert gives you the inquiry type, a short reference and where to find
          the request. You can keep using the shared inbox without texts.
        </p>
        <p>
          “If you join, you’ll get a confirmation and one automated text per new inquiry. Message frequency
          varies with inquiry volume. Message and data rates may apply. Reply STOP to cancel or HELP for help.
          You can also email <a href={"mailto:" + inquiryMailbox}>{inquiryMailbox}</a>.
        </p>
        <p>
          “Please review our <Link href="/terms-of-use">Terms of Service</Link> and{" "}
          <Link href="/privacy-policy">Privacy Policy</Link>. Do you agree to receive these recurring staff
          texts from Hot Beam Productions? Please answer yes or no.”
        </p>
      </blockquote>
      <h2>If the staff member says yes</h2>
      <p>“Which mobile number would you like us to use?”</p>
      <p>
        Read the number back. Record the affirmative response privately and send the enrollment confirmation
        when the number is enrolled.
      </p>
      <blockquote className="mt-4 border-l-2 border-[#c91937] pl-4">
        Hot Beam Productions staff alerts are on. One text per new inquiry. Frequency varies.
        Msg &amp; data rates may apply. Reply HELP for help or STOP to cancel.
      </blockquote>
      <h2>If they decline or are unsure</h2>
      <p>“We’ll leave texts off. You can still check the inbox or the admin site.”</p>
      <p>Do not enroll the person or send a confirmation.</p>
    </main>
  );
}
