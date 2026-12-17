"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, ChevronDown, RefreshCw } from "lucide-react";
import { needsAttention } from "@/lib/delivery-health";
import { inquiriesPerHundred, posthogReports, type ReportResult } from "@/lib/inquiry-insights";
import type {
  DeliveryStatus,
  Inquiry,
  InquiryResponse,
  InquiryType,
  ReportRow,
  Source,
} from "@/lib/leads-types";
import { errorMessage, useWorkspace } from "./workspace";
import { inquiryMailbox } from "@/lib/leads-types";

const labels: Record<InquiryType, string> = {
  production: "Production",
  rental: "Equipment rental",
  general: "General contact",
};
const sources: Record<Source, string> = {
  organic: "Organic search",
  paid: "Paid campaign",
  ai: "AI referral",
  social: "Social media",
  referral: "Referring site",
  direct: "Direct or unknown",
};
const statuses: Record<DeliveryStatus, string> = {
  disabled: "Disabled",
  pending: "Pending",
  sending: "Sending",
  sent: "Accepted by provider",
  delivered: "Delivered",
  failed: "Failed",
  unknown: "Unconfirmed",
  simulated: "Simulated",
};
const timestamp = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function RecordDetail({ record }: { record: Inquiry }) {
  const alerts: [string, DeliveryStatus, string?][] = [["Email to shared inbox", record.emailStatus]];
  if (record.hubspotStatus) {
    const outcomes = { created: "Created", matched: "Matched" };
    alerts.push([
      "HubSpot contact",
      record.hubspotStatus,
      record.hubspotAction ? outcomes[record.hubspotAction] : "Matched or created",
    ]);
  }
  if (record.posthogStatus) alerts.push(["PostHog inquiry", record.posthogStatus, "Accepted"]);
  if (record.smsStatus.every((state) => state === "disabled")) {
    alerts.push(["Text alerts", "disabled"]);
  } else {
    alerts.push(
      ["Text to Daniel", record.smsStatus[0]],
      ["Text to Beau", record.smsStatus[1]],
      ["Text to Camdan", record.smsStatus[2]],
    );
  }
  return (
    <div className="hb-record-body" id={"detail-" + record.id}>
      <section>
        <h2>{record.sourceItem || record.eventType || labels[record.type]}</h2>
        <p className="hb-muted">{[record.email, record.phone].filter(Boolean).join(" · ")}</p>
        <p className="hb-message">{record.message}</p>
        <p>{[record.venue, record.eventDate, record.gearNeeds.join(", ")].filter(Boolean).join(" · ")}</p>
        <p className="hb-meta">
          <b>Source</b> {sources[record.source]}
          <b>First page</b> {record.landingPage || "Unknown"}
          {record.campaign && (
            <>
              <b>Campaign</b> {record.campaign}
            </>
          )}
        </p>
      </section>
      <section>
        <h3>Notifications and integrations</h3>
        <dl>
          {alerts.map(([label, state, success]) => (
            <Fragment key={label}>
              <dt>{label}</dt>
              <dd data-state={state}>
                {state === "delivered" && success ? success : statuses[state] || "Unconfirmed"}
              </dd>
            </Fragment>
          ))}
        </dl>
        {record.hubspotContactUrl && (
          <a
            className="hb-button hb-contact-link"
            href={record.hubspotContactUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open HubSpot contact <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        )}
      </section>
    </div>
  );
}

function ReportTable({ title, rows }: { title: string; rows: ReportRow[] }) {
  return (
    <table>
      <thead>
        <tr>
          <th>{title}</th>
          <th>Visits</th>
          <th>Inquiries</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, visits, inquiries }) => (
          <tr key={label}>
            <th scope="row">
              {title === "Source" && Object.hasOwn(sources, label) ? sources[label as Source] : label}
            </th>
            <td>{visits}</td>
            <td>{inquiries}</td>
          </tr>
        ))}
        {!rows.length && (
          <tr>
            <td colSpan={3} className="hb-muted">
              No activity in this period.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

const searchConsole = "https://search.google.com/search-console";
const property = "?resource_id=sc-domain%3Ahotbeamproductions.com";
const performanceReport =
  searchConsole +
  "/performance/search-analytics" +
  property +
  "&metrics=CLICKS%2CIMPRESSIONS%2CCTR%2CPOSITION";
const searchReports = [
  ["Search queries", performanceReport + "&breakdown=query"],
  ["Top pages", performanceReport + "&breakdown=page"],
  ["Google AI features", searchConsole + "/performance/search-analytics/ai" + property],
  ["Page indexing", searchConsole + "/index" + property],
];

function SearchReports() {
  return (
    <section className="hb-search-reports" aria-labelledby="search-console-title">
      <h2 id="search-console-title">Google Search Console</h2>
      <p className="hb-muted">
        Open Hot Beam’s reports with an authorized Google account. Google has its own date filters.
      </p>
      <div className="hb-actions">
        {searchReports.map(([label, href]) => (
          <a className="hb-button" href={href} key={label} target="_blank" rel="noopener noreferrer">
            {label} <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        ))}
      </div>
    </section>
  );
}

function Reports({ report, posthogUrl }: ReportResult) {
  const insights = posthogReports(posthogUrl, report.days);
  return (
    <div className="hb-reports">
      <div className="hb-totals">
        {Object.entries({
          Visits: report.visits,
          Inquiries: report.inquiries,
          "Per 100 visits": inquiriesPerHundred(report),
          Production: report.byType.production,
          Rentals: report.byType.rental,
          General: report.byType.general,
        }).map(([name, count]) => (
          <div key={name}>
            <span>{name}</span>
            <strong>{count.toLocaleString("en-US")}</strong>
          </div>
        ))}
      </div>
      <p className="hb-muted">Corporate event requests within production · {report.corporateInquiries}</p>
      {insights.length > 0 && (
        <section className="hb-search-reports" aria-labelledby="posthog-title">
          <h2 id="posthog-title">PostHog</h2>
          <p className="hb-muted">
            Explore the last {report.days} days in PostHog. The funnel counts visits that led to an inquiry.
            Website totals count every submission, including repeat requests.
          </p>
          <div className="hb-actions">
            {insights.map(({ label, url }) => (
              <a className="hb-button" href={url} key={label} target="_blank" rel="noopener noreferrer">
                {label} <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            ))}
          </div>
        </section>
      )}
      <SearchReports />
      <ReportTable title="Source" rows={report.bySource} />
      <ReportTable title="First page" rows={report.byLandingPage} />
      <ReportTable title="Campaign" rows={report.byCampaign} />
    </div>
  );
}

export function Inquiries({ reports }: { reports: boolean }) {
  const { request } = useWorkspace();
  const review = useSearchParams().get("delivery") === "attention";
  const [response, setResponse] = useState<InquiryResponse>();
  const [summary, setSummary] = useState<ReportResult>();
  const [expanded, setExpanded] = useState("");
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const [days, setDays] = useState(30);
  const records = response?.records || [];
  const issues = reports ? [] : records.filter(needsAttention);
  const visible = review ? issues : records;

  const load = useCallback(
    (period: number, cursor?: string, signal?: AbortSignal) => {
      const query = new URLSearchParams({ days: String(period) });
      if (cursor) query.set("cursor", cursor);
      const result = reports
        ? request<ReportResult>("/api/admin/reports?" + query, { signal }).then((next) => {
            if (signal?.aborted) return;
            setSummary(next);
            setDays(period);
          })
        : request<InquiryResponse>("/api/admin/inquiries?" + query, { signal }).then((next) => {
            if (signal?.aborted) return;
            setResponse((previous) =>
              cursor && previous ? { ...next, records: [...previous.records, ...next.records] } : next,
            );
          });
      return result
        .catch((failure) => {
          if (!signal?.aborted) setError(errorMessage(failure));
        })
        .finally(() => {
          if (!signal?.aborted) setPending(false);
        });
    },
    [request, reports],
  );

  useEffect(() => {
    const abort = new AbortController();
    void load(30, undefined, abort.signal);
    return () => abort.abort();
  }, [load]);

  function reload(period: number, cursor?: string) {
    setPending(true);
    setError("");
    void load(period, cursor);
  }

  return (
    <>
      <div className="hb-topline">
        <h1>{reports ? "Inquiry reports" : "Inquiry history"}</h1>
        <div className="hb-actions">
          {!reports && (
            <Link
              className="hb-button"
              href={review ? "/admin/inquiries" : "/admin/inquiries?delivery=attention"}
              scroll={false}
            >
              {review ? "Show all inquiries" : "Needs attention" + (response ? ` (${issues.length})` : "")}
            </Link>
          )}
          {reports && (
            <select
              aria-label="Report period"
              value={days}
              disabled={pending}
              onChange={(event) => reload(Number(event.target.value))}
            >
              {[30, 60, 90].map((n) => (
                <option key={n} value={n}>
                  Last {n} days
                </option>
              ))}
            </select>
          )}
          <button className="hb-button" onClick={() => reload(days)} disabled={pending}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>
      {pending && <p role="status">Loading…</p>}
      {error && (
        <p role="alert" className="hb-error">
          {error}
        </p>
      )}
      {reports && summary && <Reports {...summary} />}
      {!reports && response && (
        <>
          {review && (
            <p className="hb-muted" role="status">
              Showing failed or unconfirmed deliveries among {records.length} loaded{" "}
              {records.length === 1 ? "inquiry" : "inquiries"}.
            </p>
          )}
          <div className="hb-labels hb-lead-grid" aria-hidden="true">
            <span>From</span>
            <span>Request</span>
            <span>Source</span>
            <span>Received (MT)</span>
          </div>
          {!visible.length && (
            <p className="hb-empty">{review ? "No loaded inquiries need attention." : "No inquiries yet."}</p>
          )}
          {visible.map((record) => (
            <div key={record.id} className="hb-record">
              <button
                className="hb-row hb-lead-grid"
                aria-expanded={expanded === record.id}
                aria-controls={expanded === record.id ? "detail-" + record.id : undefined}
                onClick={() => setExpanded(expanded === record.id ? "" : record.id)}
              >
                <strong>{record.name}</strong>
                <span>{labels[record.type]}</span>
                <span className="hb-muted">{sources[record.source]}</span>
                <time dateTime={record.submittedAt}>{timestamp.format(new Date(record.submittedAt))}</time>
                <ChevronDown size={18} />
              </button>
              {expanded === record.id && <RecordDetail record={record} />}
            </div>
          ))}
          {response.nextCursor && (
            <button
              className="hb-button"
              disabled={pending}
              onClick={() => reload(days, response.nextCursor!)}
            >
              Load older inquiries
            </button>
          )}
          <p className="hb-footnote">
            Website inquiries go to <b>{inquiryMailbox}</b>. Reply in the shared Gmail inbox. Admin keeps each
            submission for 24 months.
          </p>
        </>
      )}
    </>
  );
}
