import { createHash } from "node:crypto";

type Settings = Readonly<Record<string, string | undefined>>;
type Setup = "configured" | "off" | "missing";
type Check = "verified" | "unavailable" | "mismatch";

interface Service<State extends string = Setup> {
  status: State;
  enabled: boolean;
  configured: boolean;
  url: string | null;
}

export interface IntegrationStatus {
  gmail: Service;
  hubspot: Service<Setup | Check> & { connectedAppsUrl: string | null };
  posthog: Service;
  twilio: Service;
  zoho: { status: "external"; url: string; syncUrl: string | null };
}

function service(enabled: boolean, configured: boolean, url: string | null): Service {
  return { enabled, configured, url, status: !enabled ? "off" : configured ? "configured" : "missing" };
}

// Links use only fixed provider hosts and decimal IDs from the deployment.
function accountId(value?: string) {
  const id = value?.trim();
  return id && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? id : null;
}

function mailConfigured(env: Settings) {
  // A configured Worker takes precedence over the optional Resend fallback.
  if (env.HB_MAIL_SECRET) return env.HB_MAIL_SECRET.trim().length >= 32;
  return (
    !!env.RESEND_API_KEY?.trim() &&
    /^[\w.+-]+@([\w-]+\.)*hotbeamproductions\.com$/i.test(env.HB_FROM_EMAIL ?? "")
  );
}

function smsConfigured(env: Settings) {
  const sid = env.TWILIO_ACCOUNT_SID?.trim() ?? "";
  const key = env.TWILIO_API_KEY_SID?.trim();
  const secret = env.TWILIO_API_KEY_SECRET?.trim();
  const credentials =
    key || secret ? !!secret && /^SK[0-9a-f]{32}$/i.test(key ?? "") : !!env.TWILIO_AUTH_TOKEN?.trim();
  const numbers = [env.TWILIO_FROM, env.HB_SMS_DANIEL, env.HB_SMS_BEAU, env.HB_SMS_CAMDAN].map(
    (number) => number?.trim() ?? "",
  );
  return (
    /^AC[0-9a-f]{32}$/i.test(sid) &&
    credentials &&
    numbers.every((number) => /^\+[1-9]\d{7,14}$/.test(number)) &&
    new Set(numbers).size === numbers.length
  );
}

async function checkAccount(id: string, token: string, send: typeof fetch): Promise<Check> {
  try {
    const response = await send("https://api.hubapi.com/account-info/v3/details", {
      method: "GET",
      headers: { Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
      redirect: "error",
    });
    if (response.status !== 200) return "unavailable";
    const data = await response.json();
    const value: unknown = data?.portalId;
    const returned = typeof value === "string" || typeof value === "number" ? accountId(String(value)) : null;
    if (!returned) return "unavailable";
    return returned === id ? "verified" : "mismatch";
  } catch {
    return "unavailable";
  }
}

export function posthogProject(env: Settings) {
  const region = env.POSTHOG_REGION;
  const project = accountId(env.POSTHOG_PROJECT_ID);
  return (region === "us" || region === "eu") && project
    ? `https://${region}.posthog.com/project/${project}`
    : null;
}

export async function integrationStatus(env: Settings, send: typeof fetch): Promise<IntegrationStatus> {
  const live = env.VERCEL_ENV === "production" && env.HB_DELIVERY_MODE === "live";
  const portal = accountId(env.HUBSPOT_PORTAL_ID);
  const token = env.HUBSPOT_ACCESS_TOKEN?.trim();
  const enabled = live && env.HB_HUBSPOT_ENABLED === "true";
  const fingerprint = env.HUBSPOT_SERVICE_FINGERPRINT;
  const pinned = !!(
    portal &&
    token &&
    !/\s/.test(token) &&
    fingerprint &&
    createHash("sha256")
      .update(portal + ":" + token)
      .digest("hex") === fingerprint
  );
  let status: Setup | Check = "off";
  if (enabled) {
    if (!fingerprint || !portal || !token || /\s/.test(token)) status = "missing";
    else if (!pinned) status = "mismatch";
    else status = await checkAccount(portal, token, send);
  }

  const region = env.POSTHOG_REGION;
  const validRegion = region === "us" || region === "eu";
  const analytics = validRegion && /^phc_[a-zA-Z0-9_-]+$/.test(env.POSTHOG_PROJECT_TOKEN?.trim() ?? "");
  const account = accountId(env.HUBSPOT_ZOHO_ACCOUNT_ID);
  const linkPortal = portal && status !== "mismatch";
  const hubspot = "https://app-na2.hubspot.com";
  return {
    gmail: service(live, mailConfigured(env), "https://mail.google.com/"),
    hubspot: {
      enabled,
      configured: pinned && status !== "mismatch",
      status,
      url: linkPortal ? `${hubspot}/contacts/${portal}/objects/0-1/views/all/list` : null,
      connectedAppsUrl: linkPortal ? `${hubspot}/connected-apps/${portal}/installed` : null,
    },
    posthog: service(live && env.HB_POSTHOG_ENABLED === "true", analytics, posthogProject(env)),
    twilio: service(live && env.HB_SMS_ENABLED === "true", smsConfigured(env), "https://console.twilio.com/"),
    zoho: {
      status: "external",
      url: "https://books.zoho.com/",
      syncUrl:
        linkPortal && account
          ? `${hubspot}/data-sync/${portal}/app/284309/account/${account}/settings/object-view`
          : null,
    },
  };
}
