"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import {
  deliveryLabels,
  type DeliveryCounts,
  type DeliverySummary,
  type Provider,
} from "@/lib/delivery-health";
import { useWorkspace } from "./workspace";
import "./delivery-health.css";

const providers: [Provider, string][] = [
  ["gmail", "Gmail"],
  ["hubspot", "HubSpot"],
  ["posthog", "PostHog"],
  ["twilio", "Twilio"],
];
const outcomes = Object.keys(deliveryLabels) as (keyof DeliveryCounts)[];

function Results({ counts, provider }: { counts: DeliveryCounts; provider: Provider }) {
  const reported = outcomes.filter((key) => counts[key]);
  if (!reported.length || (reported.length === 1 && reported[0] === "missing")) return <dd>No reports</dd>;
  if (reported.length === 1 && reported[0] === "disabled") return <dd>Disabled</dd>;
  return reported.map((key) => {
    let label: string = deliveryLabels[key];
    if (key === "delivered" && provider === "hubspot") label = "matched or created";
    if (key === "delivered" && provider === "posthog") label = "accepted";
    return (
      <dd key={key} data-state={key}>
        {counts[key]} {label}
      </dd>
    );
  });
}

function scope(summary?: DeliverySummary) {
  if (!summary) return "Checking recent inquiries…";
  if (!summary.sample) return "No inquiries yet.";
  const sample = summary.sample === 1 ? "inquiry" : summary.sample + " inquiries";
  return `Latest ${sample}. Each staff text counts separately.`;
}

export function DeliveryHealth() {
  const { editor, request } = useWorkspace();
  const [summary, setSummary] = useState<DeliverySummary>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!editor.canReadInquiries) return;
    const controller = new AbortController();
    const { signal } = controller;
    void request<DeliverySummary>("/api/admin/inquiries/health", { signal })
      .then((result) => {
        if (!signal.aborted) setSummary(result);
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [editor.canReadInquiries, request]);

  if (!editor.canReadInquiries) return null;
  const issues = summary?.attention || 0;
  return (
    <section className="hb-delivery" aria-labelledby="hb-delivery-title">
      <div className="hb-delivery-head">
        <div>
          <h2 id="hb-delivery-title">Inquiry delivery</h2>
          <p className={failed ? "hb-error" : "hb-muted"} role="status">
            {failed ? "Delivery results are unavailable." : scope(summary)}
          </p>
        </div>
        <Link
          className={issues ? "hb-inline hb-error" : "hb-inline"}
          href={issues ? "/admin/inquiries?delivery=attention" : "/admin/inquiries"}
        >
          {issues ? `Review ${issues} ${issues === 1 ? "inquiry" : "inquiries"}` : "Inquiry history"}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {!!summary?.sample && (
        <dl>
          {providers.map(([key, name]) => (
            <div key={key}>
              <dt>{name}</dt>
              <Results counts={summary.counts[key]} provider={key} />
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
