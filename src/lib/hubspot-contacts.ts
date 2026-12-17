import type { Submission } from "./leads-types";

const accountInfo = "https://api.hubapi.com/account-info/v3/details";
const contacts = "https://api.hubapi.com/crm/v3/objects/contacts";
type Result = "ok" | "retry" | "failed";

function rejection(status: number): Result {
  return [408, 423, 429, 477].includes(status) || status >= 500 ? "retry" : "failed";
}

/** Match by email and create only. A repeated inquiry never changes an existing contact. */
export async function hubspotContact(
  record: Submission,
  config: { token: string; portalId: string },
  send: typeof fetch,
): Promise<Result> {
  const token = config.token.trim();
  const portalId = config.portalId.trim();
  if (!token || /\s/.test(token) || !/^[1-9]\d*$/.test(portalId)) return "failed";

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
      const match = data.results[0]?.properties?.email;
      return data.total > 0 && typeof match === "string" && match.toLowerCase() === email ? "ok" : "failed";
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
    return typeof contact?.id === "string" && contact.id ? "ok" : "retry";
  } catch {
    // A timeout may have happened after insertion. A retry always rechecks the address.
    return "retry";
  }
}
