"use client";
import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { attribution } from "./tracking";
import type { Website } from "@/lib/site";
import type { InquiryType } from "@/lib/leads-types";

const eventNames: Record<string, string> = {
  "concerts-touring": "Concerts & Touring",
  "corporate-events": "Corporate Events",
  festivals: "Festivals",
};
const services = {
  production: "Full production",
  lasers: "Lasers",
  lighting: "Lighting",
  video: "Video",
  staging: "Staging & rigging",
  effects: "Special effects",
};
type Props = {
  content: Website["contact"];
  initial: InquiryType;
  event: string;
  service: string;
  model: string;
  laser: boolean;
  email: string;
  local: boolean;
  preview: boolean;
};
export function InquiryForm({
  content: c,
  initial,
  event,
  service,
  model,
  laser,
  email,
  local,
  preview,
}: Props) {
  const [type, setType] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [token, setToken] = useState("");
  const gate = useRef<TurnstileInstance>(null);
  const id = useRef("");
  const locked = useRef(false);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const rental = type === "rental",
    production = type === "production";
  const options = { production: c.productionLabel, rental: c.rentalLabel, general: c.generalLabel };
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (preview || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      id.current ||= crypto.randomUUID();
      const visit = attribution();
      const body = {
        ...visit,
        visitId: visit.id,
        id: id.current,
        type,
        name: form.get("name"),
        email: form.get("email"),
        phone: form.get("phone"),
        eventType: form.get("eventType") || "",
        gearNeeds: form.getAll("gearNeeds"),
        venue: form.get("venue") || "",
        eventDate: form.get("eventDate") || "",
        sourceItem: rental ? model : "",
        message: form.get("message"),
        companyWebsite: form.get("companyWebsite"),
        turnstileToken: token,
      };
      const response = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(18000),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setError(result.error || "Please check your entries and try again.");
        return;
      }
      setSuccess(true);
      id.current = "";
    } catch {
      setError("We couldn’t confirm receipt. Your message is still here. Try again or email our team.");
    } finally {
      locked.current = false;
      setBusy(false);
      setToken("");
      gate.current?.reset();
    }
  }
  if (success)
    return (
      <div className="hb-thanks" role="status">
        <h2>{c.successTitle}</h2>
        <p>{c.successMessage}</p>
        {local && <p>Private preview. No email or texts were sent.</p>}
        <button type="button" onClick={() => setSuccess(false)}>
          Send another inquiry
        </button>
      </div>
    );
  return (
    <>
      <div className="hb-tabs" role="group" aria-label="Inquiry type" id="contact-form">
        {(Object.keys(options) as InquiryType[]).map((k) => (
          <button
            type="button"
            key={k}
            disabled={busy}
            onClick={() => {
              setType(k);
              setError("");
            }}
            aria-pressed={k === type}
          >
            {options[k]}
          </button>
        ))}
      </div>
      <form onSubmit={send}>
        {rental && model && <p className="span hb-model">Rental inquiry · {model}</p>}
        {rental && (
          <div className="span hb-hint">
            <p>{c.rentalHelp}</p>
            {(laser || !model) && <p>{c.laserHelp}</p>}
          </div>
        )}
        <label>
          Name
          <input name="name" autoComplete="name" required maxLength={120} pattern={".*\\S.*"} />
        </label>
        <label>
          Email
          <input name="email" autoComplete="email" type="email" required maxLength={254} />
        </label>
        <label>
          Phone (optional)
          <input name="phone" autoComplete="tel" type="tel" maxLength={40} />
        </label>
        {production && (
          <label>
            Event type
            <select name="eventType" defaultValue={Object.hasOwn(eventNames, event) ? eventNames[event] : ""}>
              <option value="">Select an event type (optional)</option>
              {[...Object.values(eventNames), "Private event", "Other"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        )}
        {type !== "general" && (
          <>
            <label>
              {rental ? "Rental dates" : "Event date"} (optional)
              <input name="eventDate" maxLength={40} placeholder="Date or date range" />
            </label>
            <label className={rental ? "span" : ""}>
              Venue or city (optional)
              <input name="venue" maxLength={200} />
            </label>
          </>
        )}
        {production && (
          <fieldset className="span">
            <legend>Which services do you need? (optional)</legend>
            <div>
              {Object.entries(services).map(([slug, label]) => (
                <label key={slug}>
                  <input type="checkbox" name="gearNeeds" value={label} defaultChecked={service === slug} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="span">
          {production ? "Tell us about your event" : rental ? "What equipment do you need?" : "Message"}
          <textarea
            name="message"
            required
            rows={5}
            maxLength={5000}
            placeholder={production ? c.productionHelp : undefined}
          />
        </label>
        <input hidden tabIndex={-1} name="companyWebsite" autoComplete="off" aria-hidden="true" />
        {!local && !preview && (
          <div className="span">
            {siteKey ? (
              <Turnstile
                ref={gate}
                siteKey={siteKey}
                options={{ theme: "light", size: "flexible", action: "contact" }}
                onSuccess={setToken}
                onExpire={() => setToken("")}
                onError={() => setError("Verification is unavailable. Try again or email us directly.")}
              />
            ) : (
              <p role="alert">
                Verification is unavailable. Please <a href={"mailto:" + email}>email us directly</a>.
              </p>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="span">
            {error} <a href={"mailto:" + email}>{email}</a>
          </p>
        )}
        <div className="span hb-submit">
          <button type="submit" disabled={busy || preview || (!local && !token)} className="hb-button">
            {busy ? "Sending…" : c.submitLabel}
          </button>
          <small>
            {preview
              ? "Submissions are disabled in draft preview."
              : local
                ? "Private preview · Delivery is simulated."
                : "An inquiry does not reserve a date or equipment."}{" "}
            <Link href="/privacy-policy">Privacy policy</Link>
          </small>
        </div>
      </form>
    </>
  );
}
