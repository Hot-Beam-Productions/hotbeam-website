"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  ContactRound,
  Mail,
  BookOpen,
  MessageSquare,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import type { IntegrationStatus } from "@/lib/integration-status";
import { inquiriesPerHundred, posthogReports, type ReportResult } from "@/lib/inquiry-insights";
import { inquiryMailbox } from "@/lib/leads-types";
import { DeliveryHealth } from "./delivery-health";
import { useWorkspace } from "./workspace";
import "./dashboard.css";

type Status = IntegrationStatus[keyof IntegrationStatus]["status"];
const states: Record<Status, string> = {
  configured: "Configured",
  verified: "Account verified",
  off: "Off",
  unavailable: "Check failed",
  mismatch: "Account mismatch",
  missing: "Setup incomplete",
  external: "Managed in HubSpot",
};

function External({ href, children }: { href?: string | null; children: ReactNode }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children} <ArrowUpRight size={15} aria-hidden="true" />
    </a>
  );
}

function Service({
  title,
  icon: Icon,
  state,
  description,
  children,
}: {
  title: string;
  icon: LucideIcon;
  state: Status;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="hb-service">
      <h3>
        <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
        {title}
      </h3>
      <span data-state={state} className="hb-status">
        {states[state]}
      </span>
      <p>{description}</p>
      <div className="hb-service-links">{children}</div>
    </div>
  );
}

function Tools({ data }: { data: IntegrationStatus }) {
  const { gmail, hubspot, zoho, twilio, posthog } = data;
  const funnel = posthogReports(posthog.url, 30)[0];
  return (
    <section aria-labelledby="hb-tools-title" className="hb-connections">
      <h2 id="hb-tools-title">Business tools</h2>
      <Service
        title="Gmail"
        icon={Mail}
        state={gmail.status}
        description={<>Inquiries go to {inquiryMailbox}. Reply from the shared inbox.</>}
      >
        <External href={gmail.url}>Open Gmail</External>
      </Service>
      <Service
        title="HubSpot"
        icon={ContactRound}
        state={hubspot.status}
        description={
          hubspot.status === "mismatch"
            ? "Contact sync is blocked. Check the website’s HubSpot credentials."
            : hubspot.status === "unavailable"
              ? "Couldn’t verify the HubSpot account. Refresh to check again."
              : "New inquiries match by email. The website only creates a contact when there’s no match."
        }
      >
        <External href={hubspot.url}>Contacts</External>
        <External href={hubspot.connectedAppsUrl}>Connected apps</External>
      </Service>
      <Service
        title="Zoho Books"
        icon={BookOpen}
        state={zoho.status}
        description="For a new customer, confirm their email and set their HubSpot lifecycle stage to Customer. Review duplicates in the sync log."
      >
        <External href={zoho.syncUrl?.replace(/object-view$/, "record-view")}>Sync log</External>
        <External href={zoho.syncUrl}>Settings</External>
        <External href={zoho.url}>Books</External>
      </Service>
      <Service
        title="PostHog"
        icon={ChartNoAxesCombined}
        state={posthog.status}
        description="See which visits lead to inquiries. Contact details and messages stay out of analytics."
      >
        <External href={funnel?.url}>Visit to inquiry</External>
        <External href={posthog.url && posthog.url + "/activity/events"}>Events</External>
      </Service>
      <Service
        title="Twilio"
        icon={MessageSquare}
        state={twilio.status}
        description={
          !twilio.configured
            ? "Setup is incomplete. Check the messaging key, sender and staff numbers."
            : twilio.enabled
              ? "New inquiries trigger staff texts. Check each recipient’s delivery status in inquiry history."
              : "The messaging key and staff numbers are set. Sending is off. Check toll-free approval in Twilio before activation."
        }
      >
        <External href={twilio.url}>Console</External>
        <External href="/staff-alerts/consent">Consent script</External>
      </Service>
      <p className="hb-footnote">
        Refresh checks HubSpot access and website settings. Open the sync log for Zoho results or the Twilio
        console for registration status.
      </p>
    </section>
  );
}

function Activity({ result }: { result?: ReportResult }) {
  const report = result?.report;
  return (
    <section className="hb-activity" aria-label="Website activity over the last 30 days">
      <div className="hb-activity-head">
        <h2>Last 30 days</h2>
        <Link className="hb-inline" href="/admin/reports">
          View reports <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <dl>
        {[
          ["Website visits", report?.visits],
          ["Inquiries", report?.inquiries],
          ["Inquiries per 100 visits", report && inquiriesPerHundred(report)],
          ["Production", report?.byType.production],
          ["Rentals", report?.byType.rental],
          ["General", report?.byType.general],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value?.toLocaleString("en-US") ?? "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function useDashboardData<T>(path: string, revision: number) {
  const { request } = useWorkspace();
  const [state, setState] = useState<{ revision: number; data?: T; failed?: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void request<T>(path, { signal })
      .then((data) => {
        if (!signal.aborted) setState({ revision, data });
      })
      .catch(() => {
        if (!signal.aborted) setState({ revision, failed: true });
      });
    return () => controller.abort();
  }, [request, path, revision]);
  return state?.revision === revision ? state : undefined;
}

export function Dashboard() {
  const [revision, refresh] = useState(0);
  const activity = useDashboardData<ReportResult>("/api/admin/reports", revision);
  const tools = useDashboardData<IntegrationStatus>("/api/admin/integrations", revision);
  const busy = !activity || !tools;
  return (
    <div className="hb-dashboard">
      <div className="hb-topline">
        <h1>Dashboard</h1>
        <button className="hb-button" disabled={busy} onClick={() => refresh((value) => value + 1)}>
          <RefreshCw size={15} aria-hidden="true" /> {busy ? "Checking…" : "Refresh"}
        </button>
      </div>
      {activity?.failed ? (
        <p className="hb-error" role="alert">
          Website totals are unavailable. Refresh to try again.
        </p>
      ) : (
        <Activity result={activity?.data} />
      )}
      <DeliveryHealth key={revision} />
      {tools?.data ? (
        <Tools data={tools.data} />
      ) : tools?.failed ? (
        <p className="hb-error" role="alert">
          Business tools are unavailable. Refresh to try again.
        </p>
      ) : (
        <p className="hb-muted" role="status">
          Checking business tools…
        </p>
      )}
    </div>
  );
}
