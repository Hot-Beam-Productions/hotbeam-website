import { createHash } from "node:crypto";
import type { HubspotAction, Submission } from "./leads-types";

const accountInfo = "https://api.hubapi.com/account-info/v3/details";
const contacts = "https://api.hubapi.com/crm/v3/objects/contacts";
type Result = "ok" | "retry" | "failed";

export interface HubspotReceipt {
  contactId: string;
  action: HubspotAction;
}

// HubSpot IDs are decimal strings. Never round a large record ID through Number.
export function isHubspotId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d{0,18}$/.test(value);
}

export function hubspotConfig() {
  const token = process.env.HUBSPOT_ACCESS_TOKEN?.trim();
  const portalId = process.env.HUBSPOT_PORTAL_ID?.trim();
  if (
    process.env.VERCEL_ENV !== "production" ||
    process.env.HB_DELIVERY_MODE !== "live" ||
    process.env.HB_HUBSPOT_ENABLED !== "true" ||
    !token ||
    /\s/.test(token) ||
    !isHubspotId(portalId)
  ) return;
  const fingerprint = createHash("sha256").update(portalId + ":" + token).digest("hex");
  return { portalId, token, verified: fingerprint === process.env.HUBSPOT_SERVICE_FINGERPRINT };
}

function rejection(status: number): Result {
  return [408, 423, 429, 477].includes(status) || status >= 500 ? "retry" : "failed";
}

/** Match by email and create only. A repeated inquiry never changes an existing contact. */
export async function hubspotContact(
  record: Submission,
  config: { token: string; portalId: string },
  send: typeof fetch,
  onContact?: (receipt: HubspotReceipt) => void,
): Promise<Result> {
  const token = config.token.trim();
  const portalId = config.portalId.trim();
  if (!token || /\s/.test(token) || !isHubspotId(portalId)) return "failed";

  function remember(id: unknown, action: HubspotAction) {
    const contactId = Number.isSafeInteger(id) ? String(id) : id;
    if (isHubspotId(contactId)) onContact?.({ contactId, action });
  }

  // Share one deadline across all calls, including conflict reconciliation.
  const signal = AbortSignal.timeout(8000);
  const post = (url: string, body: object) =>
    send(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      signal,
      redirect: "error",
      cache: "no-store",
      body: JSON.stringify(body),
    });

  try {
    // Service keys use the account details API. Check the destination without any customer data.
    const check = await send(accountInfo, {
      method: "GET",
      headers: { Authorization: "Bearer " + token },
      signal,
      redirect: "error",
      cache: "no-store",
    });
    if (check.status !== 200) return rejection(check.status);
    const info = await check.json();
    if (
      !(
        info?.portalId === portalId ||
        (Number.isSafeInteger(info?.portalId) && String(info.portalId) === portalId)
      )
    )
      return "failed";

    const email = record.email.trim().toLowerCase();
    const lookup = async (): Promise<Result | "absent"> => {
      const response = await post(contacts + "/search", {
        filterGroups: [{ filters: [{ propertyName: "email", operator: "EQ", value: email }] }],
        properties: ["email"],
        limit: 1,
      });
      if (response.status !== 200) return rejection(response.status);
      const data = await response.json();
      if (!Array.isArray(data?.results)) return "failed";
      if (data.total === 0 && data.results.length === 0) return "absent";
      const candidate = data.results[0];
      const match = candidate?.properties?.email;
      if (!(data.total > 0 && typeof match === "string" && match.toLowerCase() === email)) return "failed";
      if (data.total === 1 && data.results.length === 1) remember(candidate.id, "matched");
      return "ok";
    };
    const found = await lookup();
    if (found !== "absent") return found;

    const [firstname, ...rest] = record.name.trim().split(/\s+/);
    const phone = record.phone.trim();
    const created = await post(contacts, {
      properties: {
        email,
        firstname,
        ...(rest.length && { lastname: rest.join(" ") }),
        ...(phone && { phone }),
      },
    });
    if (created.status === 409) {
      // Concurrent inserts can win before search indexes the contact. Never PATCH on conflict.
      const confirmed = await lookup();
      return confirmed === "absent" ? "retry" : confirmed;
    }
    if (created.status !== 201) return rejection(created.status);
    const contact = await created.json();
    if (!contact?.id || !(typeof contact.id === "string" || Number.isSafeInteger(contact.id))) return "retry";
    const returnedEmail = contact.properties?.email;
    if (returnedEmail === undefined || (typeof returnedEmail === "string" && returnedEmail.toLowerCase() === email))
      remember(contact.id, "created");
    return "ok";
  } catch {
    // A timeout may have happened after insertion. A retry always rechecks the address.
    return "retry";
  }
}
