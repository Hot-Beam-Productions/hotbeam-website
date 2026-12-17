import { createHmac } from "node:crypto";
import { getDb, isLocal } from "./hb-server";
import { LiveLeads, LocalLeads } from "./leads-storage";

export function store() {
  return isLocal() ? new LocalLeads() : new LiveLeads(getDb());
}

export function json(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export const error = (message: string, status: number) => json({ success: false, error: message }, status);

function allowed(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (isLocal()) {
    return (
      !!host && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && (!origin || origin === "http://" + host)
    );
  }
  const site = new URL(process.env.HB_PUBLIC_ORIGIN || "https://www.hotbeamproductions.com");
  return origin === site.origin && site.protocol === "https:" && host === site.host;
}

export async function readPost(req: Request, channel: "inquiries" | "visits") {
  if (!allowed(req)) return error("Use Hot Beam’s contact page to submit your request.", 403);
  if (req.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
    return error("Invalid format.", 415);
  if (!isLocal()) {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) return error("Verification is unavailable. Please email us directly.", 503);
    const ip = req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-forwarded-for") || "unknown";
    const time = new Date();
    const key = createHmac("sha256", secret)
      .update([channel, ip, Math.floor(time.getTime() / 60000)].join("/"))
      .digest("hex");
    const max = channel === "inquiries" ? 6 : 60;
    if (!(await new LiveLeads(getDb()).allow(key, max, time)))
      return error("Please wait a minute before trying again.", 429);
  }

  const maxBytes = channel === "inquiries" ? 32000 : 3000;
  const reader = req.body?.getReader();
  if (!reader) return error("Empty request.", 400);
  const parts: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      return error("Request too large.", 413);
    }
    parts.push(value);
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return parsed as Record<string, unknown>;
  } catch {
    // User input is deliberately excluded from logs and error messages.
  }
  return error("Invalid request.", 400);
}

export async function verifyChallenge(token: string, action: string) {
  if (isLocal()) return true;
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!token || !secret) return false;
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret, response: token }),
    signal: AbortSignal.timeout(7000),
    cache: "no-store",
  });
  if (!res.ok) return false;
  const check = await res.json();
  const site = new URL(process.env.HB_PUBLIC_ORIGIN || "https://www.hotbeamproductions.com");
  return check.success === true && check.action === action && check.hostname === site.hostname;
}
