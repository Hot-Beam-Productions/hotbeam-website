import type { InquiryReport } from "./leads-types";

export interface ReportResult {
  report: InquiryReport;
  posthogUrl: string | null;
}

// A visit can produce multiple requests. This is a ratio, not a count of unique people.
export function inquiriesPerHundred({ visits, inquiries }: { visits: number; inquiries: number }) {
  if (!visits) return "—";
  const value = (100 * inquiries) / visits;
  return value > 0 && value < 0.1 ? "<0.1" : value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

// PostHog's InsightViz format opens an editable report in the signed-in project.
// Only these fixed event names, time ranges and property names are shared.
export function posthogReports(base: string | null, days: number) {
  if (!base || !/^https:\/\/(us|eu)\.posthog\.com\/project\/[1-9]\d*$/.test(base)) return [];
  const range = [30, 60, 90].includes(days) ? days : 30;
  const link = (query: object) =>
    base +
    "/insights/new#q=" +
    encodeURIComponent(
      JSON.stringify({
        kind: "InsightVizNode",
        source: {
          dateRange: { date_from: "-" + range + "d" },
          filterTestAccounts: false,
          properties: [],
          ...query,
        },
      }),
    );
  const series = ["visit_started", "inquiry_received"].map((event) => ({ event, kind: "EventsNode" }));
  const trends = (property?: string) =>
    link({
      kind: "TrendsQuery",
      interval: "day",
      series: (property ? series.slice(1) : series).map((event) => ({ ...event, math: "total" })),
      ...(property && {
        breakdownFilter: { breakdown_limit: 25, breakdowns: [{ property, type: "event" }] },
      }),
    });
  return [
    {
      label: "Visit to inquiry",
      url: link({
        kind: "FunnelsQuery",
        series: series.map((event) => ({ ...event, optionalInFunnel: false })),
      }),
    },
    { label: "Daily trends", url: trends() },
    { label: "Inquiries by source", url: trends("source") },
    { label: "By landing page", url: trends("landing_page") },
    { label: "By inquiry type", url: trends("inquiry_type") },
  ];
}
