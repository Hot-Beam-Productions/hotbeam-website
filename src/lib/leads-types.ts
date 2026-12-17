// Kept separate from the server-only storage and delivery adapters.
export const inquiryMailbox = "contact@hotbeamproductions.com";
export const sources = ["organic", "paid", "ai", "social", "referral", "direct"] as const;
export const inquiryTypes = ["production", "rental", "general"] as const;
export type InquiryType = (typeof inquiryTypes)[number];
export type Source = (typeof sources)[number];

export interface Attribution {
  source: Source;
  landingPage: string;
  campaign: string;
}

export interface Submission extends Attribution {
  id: string;
  type: InquiryType;
  name: string;
  email: string;
  phone: string;
  eventType: string;
  eventDate: string;
  venue: string;
  gearNeeds: string[];
  sourceItem: string;
  message: string;
}

export type DeliveryStatus =
  | "disabled"
  | "pending"
  | "sending"
  | "sent"
  | "delivered"
  | "failed"
  | "unknown"
  | "simulated";

export type HubspotAction = "created" | "matched";

export interface Inquiry extends Submission {
  submittedAt: string;
  expiresAt: string;
  emailStatus: DeliveryStatus;
  /** One per recipient in the order Daniel, Beau, Camdan. */
  smsStatus: DeliveryStatus[];
  hubspotStatus?: DeliveryStatus;
  hubspotContactUrl?: string;
  hubspotAction?: HubspotAction;
  posthogStatus?: DeliveryStatus;
}

export interface ReportRow {
  label: string;
  visits: number;
  inquiries: number;
}

export interface InquiryReport {
  days: number;
  visits: number;
  inquiries: number;
  corporateInquiries: number;
  bySource: ReportRow[];
  byLandingPage: ReportRow[];
  byCampaign: ReportRow[];
  byType: Record<InquiryType, number>;
}

export interface InquiryResponse {
  records: Inquiry[];
  nextCursor: string | null;
  report: InquiryReport;
  local: boolean;
}
