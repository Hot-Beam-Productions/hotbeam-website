"use client";
import { useEffect } from "react";
import type { Attribution, Source } from "@/lib/leads-types";

const key = "hb-visit-1";
type Session = Attribution & { id: string; time: number };
let fallback: Session | undefined;
let sent = "";
const aiHost =
  /(^|\.)(chatgpt\.com|chat\.openai\.com|claude\.ai|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/;
function classify(params: URLSearchParams): Source {
  const medium = params.get("utm_medium")?.toLowerCase() || "";
  const source = params.get("utm_source")?.toLowerCase() || "";
  let host = "";
  try {
    host = new URL(document.referrer).hostname;
  } catch {}
  if (
    params.has("gclid") ||
    params.has("msclkid") ||
    /^(cpc|ppc|paid|paid_social|display|paid_search)$/.test(medium)
  )
    return "paid";
  if (aiHost.test(host) || aiHost.test(source) || /^(chatgpt|claude|perplexity|copilot|gemini)$/.test(source))
    return "ai";
  if (
    /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org|search\.brave\.com)$/.test(
      host,
    ) ||
    medium === "organic"
  )
    return "organic";
  if (
    /(^|\.)(instagram\.com|facebook\.com|linkedin\.com|tiktok\.com|youtube\.com|t\.co|x\.com)$/.test(host) ||
    medium === "social"
  )
    return "social";
  return host && host !== location.hostname ? "referral" : "direct";
}

// A visitor can follow a server-rendered link before React records the first
// visit. Recover campaign fields only from the same site's tagged landing page.
function landingUrl() {
  const href = performance.getEntriesByType("navigation")[0]?.name || location.href;
  const entry = new URL(href, location.href);
  const tagged = (page: URL) =>
    ["gclid", "msclkid", "utm_medium", "utm_campaign", "utm_source"].some((name) =>
      page.searchParams.has(name),
    );
  if (tagged(entry) || !document.referrer) return entry;
  const from = new URL(document.referrer);
  if (
    from.origin === location.origin &&
    !from.searchParams.has("hbPreview") &&
    !/^\/(admin|api)(\/|$)/.test(from.pathname) &&
    tagged(from)
  )
    return from;
  return entry;
}

export function attribution(): Session {
  let existing = fallback;
  try {
    existing = JSON.parse(sessionStorage.getItem(key) || "null") || existing;
  } catch {}
  if (existing && Date.now() - existing.time < 1800000) return existing;
  const landing = existing ? new URL(location.href) : landingUrl();
  const query = landing.searchParams;
  const campaign = query.get("utm_campaign") || "";
  const next = {
    id: crypto.randomUUID(),
    source: classify(query),
    landingPage: landing.pathname,
    campaign: /^[\w-]{1,64}$/.test(campaign) ? campaign : "",
    time: Date.now(),
  };
  fallback = next;
  try {
    sessionStorage.setItem(key, JSON.stringify(next));
  } catch {}
  return next;
}

export function Visit() {
  useEffect(() => {
    if (location.search.includes("hbPreview=") || document.referrer.startsWith(location.origin + "/admin"))
      return;
    const first = attribution();
    if (sent === first.id) return;
    sent = first.id;
    void fetch("/api/visits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(first),
      keepalive: true,
    }).catch(() => {});
  }, []);
  return null;
}
