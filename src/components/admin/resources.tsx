"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, Plus, Trash2 } from "lucide-react";
import {
  ADMIN_HUB_DEFAULT_SETTINGS,
  createAdminHubLink,
  normalizeAdminHubSettings,
  saveAdminHubSettings,
} from "@/lib/admin-hub";
import { getSiteDoc } from "@/lib/firestore-client";
import { adminHubSettingsSchema } from "@/lib/schemas";
import type { AdminHubLink } from "@/lib/types";
import type { FirestoreMetricsResponse } from "@/lib/firestore-metrics-types";
import { ADMIN_HUB_ICON_OPTIONS, AdminHubIconGlyph } from "./admin-hub-icons";
import { useWorkspace, errorMessage } from "./workspace";
import { useUnsavedWarning } from "./use-unsaved-warning";

const resourcesKey = "hb-preview-resources";
const safeAddress = (address: string) => /^(https:\/\/|\/(?![/\\]))[^\s\\]+$/i.test(address);

function DatabaseUsage() {
  const { request } = useWorkspace();
  const [usage, setUsage] = useState<FirestoreMetricsResponse>();
  const [error, setError] = useState("");
  async function refresh() {
    setError("");
    try {
      setUsage(await request<FirestoreMetricsResponse>("/api/admin/firestore-metrics"));
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  return (
    <section className="hb-section">
      <h2>Firestore usage</h2>
      {usage && (
        <div className="hb-reports">
          <p>Updated {new Date(usage.lastUpdatedAt).toLocaleString("en-US")}</p>
          <table>
            <thead>
              <tr>
                <th>Operations</th>
                <th>24 hours</th>
                <th>7 days</th>
              </tr>
            </thead>
            <tbody>
              {(["reads", "writes", "deletes"] as const).map((name) => (
                <tr key={name}>
                  <th>{name}</th>
                  <td>{usage[name].dayTotal}</td>
                  <td>{usage[name].weekTotal}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && (
        <p role="alert" className="hb-error">
          {error}
        </p>
      )}
      <button className="hb-button" onClick={refresh}>
        {usage ? "Refresh usage" : "View usage"}
      </button>
    </section>
  );
}

export function Resources() {
  const { local } = useWorkspace();
  const [links, setLinks] = useState<AdminHubLink[]>();
  const [draft, setDraft] = useState<AdminHubLink[]>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useUnsavedWarning(!!draft && links !== draft);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const settings = local
          ? JSON.parse(localStorage.getItem(resourcesKey) || "null")
          : await getSiteDoc("adminHub").catch((error: Error) => {
              if (error.message === "Missing site document: adminHub") return null;
              throw error;
            });
        const parsed = adminHubSettingsSchema.parse(settings ?? ADMIN_HUB_DEFAULT_SETTINGS);
        if (active) setLinks(parsed.links);
      } catch {
        if (active) setError("Could not load staff links. Refresh before editing.");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [local]);

  function update(index: number, patch: Partial<AdminHubLink>) {
    setDraft((previous) => previous?.map((link, i) => (index === i ? { ...link, ...patch } : link)));
  }

  function move(index: number, offset: number) {
    if (!draft) return;
    const next = [...draft];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    setDraft(next);
  }

  async function save() {
    if (!draft || pending) return;
    setError("");
    setPending(true);
    try {
      const settings = normalizeAdminHubSettings({ links: draft });
      if (
        settings.links.some((link) => !safeAddress(link.href)) ||
        !adminHubSettingsSchema.safeParse(settings).success
      ) {
        throw new Error("Each resource needs a name, a description and an HTTPS address or a site path.");
      }
      if (local) localStorage.setItem(resourcesKey, JSON.stringify(settings));
      else await saveAdminHubSettings(settings);
      setLinks(settings.links);
      setDraft(undefined);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="hb-topline">
        <h1>Employee resources</h1>
        {links && !draft && (
          <button className="hb-button" onClick={() => setDraft(links)}>
            Edit links
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="hb-error">
          {error}
        </p>
      )}
      {draft ? (
        <fieldset className="hb-section" disabled={pending}>
          {draft.map((link, index) => (
            <div key={link.id} className="hb-part">
              <div className="hb-group">
                <label className="hb-field">
                  Link name
                  <input value={link.label} onChange={(e) => update(index, { label: e.target.value })} />
                </label>
                <label className="hb-field">
                  Description
                  <input
                    value={link.description}
                    onChange={(e) => update(index, { description: e.target.value })}
                  />
                </label>
                <label className="hb-field">
                  Address
                  <input value={link.href} onChange={(e) => update(index, { href: e.target.value })} />
                </label>
                <label className="hb-field">
                  Icon
                  <select
                    value={link.icon}
                    onChange={(e) => update(index, { icon: e.target.value as AdminHubLink["icon"] })}
                  >
                    {ADMIN_HUB_ICON_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="hb-inline">
                  <input
                    type="checkbox"
                    checked={link.external}
                    onChange={(e) => update(index, { external: e.target.checked })}
                  />
                  Open in a new tab
                </label>
              </div>
              <div className="hb-actions hb-reorder">
                <button onClick={() => move(index, -1)} aria-label="Move up" disabled={!index}>
                  <ArrowUp size={16} />
                </button>
                <button
                  onClick={() => move(index, 1)}
                  aria-label="Move down"
                  disabled={index === draft.length - 1}
                >
                  <ArrowDown size={16} />
                </button>
                <button
                  onClick={() => setDraft(draft.filter((_, i) => i !== index))}
                  aria-label="Remove link"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
          <div className="hb-actions">
            <button className="hb-button" onClick={() => setDraft([...draft, createAdminHubLink()])}>
              <Plus size={16} /> Add link
            </button>
            <button
              className="hb-button"
              onClick={() => {
                setDraft(undefined);
                setError("");
              }}
            >
              Cancel
            </button>
            <button className="hb-button primary" onClick={save}>
              {pending ? "Saving…" : "Save staff links"}
            </button>
          </div>
        </fieldset>
      ) : (
        <section className="hb-block">
          {links
            ?.filter((link) => safeAddress(link.href))
            .map((link) => (
              <a
                className="hb-resource"
                key={link.id}
                href={link.href}
                rel="noopener noreferrer"
                target={link.external ? "_blank" : undefined}
              >
                <AdminHubIconGlyph icon={link.icon} />
                <span>
                  <strong>{link.label}</strong>
                  {link.description}
                </span>
                <ArrowUpRight size={18} />
              </a>
            ))}
          {links?.length === 0 && <p className="hb-empty">No resources yet.</p>}
        </section>
      )}
      {!local && <DatabaseUsage />}
    </>
  );
}
