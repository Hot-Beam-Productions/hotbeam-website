import type { DeliveryStatus, Inquiry } from "./leads-types";

type DeliveryRow = Pick<Inquiry, "emailStatus" | "smsStatus" | "hubspotStatus" | "posthogStatus">;
export type Provider = "gmail" | "hubspot" | "posthog" | "twilio";

// A missing job means the inquiry has no report for that provider. Older records
// can predate the connection. "Sent" means accepted, without proof of arrival.
export const deliveryLabels = {
  failed: "failed",
  unknown: "unconfirmed",
  pending: "pending",
  sending: "sending",
  sent: "accepted for delivery",
  delivered: "delivered",
  simulated: "simulated",
  disabled: "disabled",
  missing: "without a report",
} satisfies Record<DeliveryStatus | "missing", string>;
type Outcome = keyof typeof deliveryLabels;
export type DeliveryCounts = Partial<Record<Outcome, number>>;

function outcome(status?: DeliveryStatus): Outcome {
  if (status === undefined) return "missing";
  return Object.hasOwn(deliveryLabels, status) ? status : "unknown";
}

export function needsAttention(row: DeliveryRow) {
  return [row.emailStatus, row.hubspotStatus, row.posthogStatus, ...row.smsStatus].some((status) => {
    const key = outcome(status);
    return key === "failed" || key === "unknown";
  });
}

export function summarizeDelivery(rows: DeliveryRow[]) {
  const counts: Record<Provider, DeliveryCounts> = { gmail: {}, hubspot: {}, posthog: {}, twilio: {} };
  function count(provider: Provider, status?: DeliveryStatus) {
    const key = outcome(status);
    const results = counts[provider];
    results[key] = (results[key] || 0) + 1;
  }
  for (const row of rows) {
    count("gmail", row.emailStatus);
    count("hubspot", row.hubspotStatus);
    count("posthog", row.posthogStatus);
    for (const status of row.smsStatus) count("twilio", status);
  }
  return { sample: rows.length, attention: rows.filter(needsAttention).length, counts };
}

export type DeliverySummary = ReturnType<typeof summarizeDelivery>;
