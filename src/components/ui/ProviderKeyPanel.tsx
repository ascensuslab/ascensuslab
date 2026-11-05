"use client";

// The key dialog's body, per provider (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md; it was AtlasKeyPanel, the Atlas Cloud key
// dialog of Phase Z3 / 2026-09-26). An account holds several named keys PER PROVIDER, one active each: this panel shows
// the provider's ACTIVE key (name + ····last4) and ADDS keys — a name (default "API key N") + the key, optionally made
// the active one; a RunPod key also takes its endpoint id per worker (runpod.json: "Endpoint id · Qwen 2.1 swap").
// Renaming, switching and deleting live in Settings › Keys (KeysBox — ST1; Costs › Keys before). POST /api/account/keys { provider, … }; the full key
// is sent exactly once (checked server-side with its provider, stored encrypted) and never displayed again — only its
// last four characters come back. The words and the "Get a key →" address come from the registry (src/lib/providers.ts);
// the Atlas words are the ones the dialog always had.
// ST1 (2026-11-05 — Daniel, a member seat: "i should not be able as a member add keys to team"): the keys are managed on
// Settings › Keys (`/settings#keys` — "Manage keys in Settings"); a MEMBER seat (useTeam().role === "member") gets the active
// key's line and TEAM_COPY.keysOwnerOnly ("Only the owner manages the account's keys.") in place of the add form and its
// button — the dialog opens from a 428, the run sheet, the Studio, the Playground and the account menu's key row.

import { useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import { Check, Hint } from "@/components/ui/fields";
import { readProviderKeyStates, type KeyState, type ProviderKeyStates } from "@/lib/providerKeys";
import { PROVIDERS, type ProviderId } from "@/lib/providers";
import { TEAM_COPY } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { RUNPOD_WORKERS } from "@/lib/workflows/runpodWorkerList";

/** ST1: where the keys are managed (Settings › Keys) and the panel's words for it */
export const KEYS_HREF = "/settings#keys";
export const KEY_PANEL_COPY = {
  manage: "Manage keys in Settings",
  switchOrManage: (n: number) => `Switch or manage (${n} keys) in Settings`,
  /** a member's link: the keys are theirs to read */
  see: "See the keys in Settings",
  /** a member, no active key for this provider */
  none: "No key on this account yet.",
} as const;

/** What the shell's Atlas setter takes: the full KeyState, or the pre-2026-09-26 {set, last4} a
 *  blocked submit (428) still reports — `set: false` there = "the server has no active key". */
export type KeyMeta = { set: boolean; last4: string | null } & Partial<Omit<KeyState, "set" | "last4">>;

const NAME_MAX = 40; // = providerKeyStore's PROVIDER_KEY_NAME_MAX

/** The words per provider: the form's line and the active key's line. */
const COPY: Record<ProviderId, { title: string; form: string; active: string; activate: string }> = {
  atlas: {
    title: "API key",
    form: "Wan 3.0 Prime videos run on your own provider account — the app charges nothing for them.",
    active: "Wan 3.0 Prime videos are billed to the active key — the app adds nothing on top.",
    activate: "Make it the active key (new videos use it)",
  },
  openrouter: {
    title: "OpenRouter key",
    form: `${PROVIDERS.openrouter.keyHelp} The app adds nothing on top.`,
    active: "LLM steps are billed to the active key — the app adds nothing on top.",
    activate: "Make it the active key (new LLM calls use it)",
  },
  runpod: {
    title: "RunPod key",
    form: PROVIDERS.runpod.keyHelp,
    active: "Swaps run on the active key and its endpoint — the app adds nothing on top.",
    activate: "Make it the active key (new swaps use it)",
  },
};


/** "API key" for a provider's first key, "API key N" after. */
export const defaultKeyName = (s: KeyState) => (s.keys.length === 0 ? "API key" : `API key ${s.keys.length + 1}`);

export default function ProviderKeyPanel({ provider, meta, onChange, adding = false, activateDefault = true, onDone }: {
  provider: ProviderId;
  /** this provider's keys */
  meta: KeyState | null;
  /** every provider's keys, as the route answered after a write */
  onChange: (s: ProviderKeyStates) => void;
  /** open straight on the add form (Settings › Keys "+ Add key") */
  adding?: boolean;
  /** the "Make it the active key" box's first state (the popover's Change: on; Settings' Add: off) */
  activateDefault?: boolean;
  /** after a key was added (the dialog closes), or the Settings link was followed */
  onDone?: () => void;
}) {
  const [form, setForm] = useState(adding);
  const [name, setName] = useState<string | null>(null); // null = the default, untouched
  const [val, setVal] = useState("");
  const [endpoints, setEndpoints] = useState<Record<string, string>>({});
  const [activate, setActivate] = useState(activateDefault);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // ST1: a member seat reads the keys; only the owner seats add them (the route refuses a member's POST with the same words)
  const member = useTeam().role === "member";
  if (meta === null) return null; // still loading — don't flash the form

  const p = PROVIDERS[provider];
  const copy = COPY[provider];
  const shownName = name ?? defaultKeyName(meta);
  const eps = Object.fromEntries(Object.entries(endpoints).map(([w, e]) => [w, e.trim()]).filter(([, e]) => e));
  const canSave = val.trim().length >= 8 && shownName.trim().length > 0 && !saving && (!p.needsEndpoint || Object.keys(eps).length > 0);

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/account/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          key: val.trim(),
          name: shownName.trim(),
          activate: meta.active ? activate : true,
          ...(p.needsEndpoint ? { extra: { endpoints: eps } } : {}),
        }),
      });
      const body: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        const e = (body as { error?: unknown }).error;
        setErr(String(e ?? `could not save the key (${res.status})`));
        return;
      }
      const next = readProviderKeyStates(body);
      if (next) onChange(next);
      setVal("");
      setName(null);
      setEndpoints({});
      setForm(false);
      onDone?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const others = meta.keys.filter((k) => !k.active).length;
  if (member) {
    // ST1: the active key's line (or "none yet"), the one line, the way to the keys — no add form, no "Add a key"
    return (
      <>
        <div className="rs-grouphead"><h4>{copy.title}</h4><span className="ln" /></div>
        {meta.active ? (
          <div className="rs-costline" data-atlas-key-active={meta.active.id} data-provider={provider}>
            <span className="n rs-mono">{meta.active.name} ····{meta.active.last4}</span>
            <span className="sp" />
            <span className="v">active</span>
          </div>
        ) : (
          <Hint>{KEY_PANEL_COPY.none}</Hint>
        )}
        <div className="rs-hint" data-keys-owner-only data-provider={provider}>{TEAM_COPY.keysOwnerOnly}</div>
        <div style={{ display: "flex", gap: 8, marginTop: 6, alignItems: "center" }}>
          <Link href={KEYS_HREF} className="st-link" onClick={() => onDone?.()} data-keys-settings>
            {KEY_PANEL_COPY.see}
          </Link>
        </div>
      </>
    );
  }
  const showForm = !meta.active || form;
  const id = (s: string) => `${provider}-key-${s}`;
  return (
    <>
      <div className="rs-grouphead"><h4>{showForm && meta.active ? `Add ${provider === "atlas" ? "an API key" : `a ${copy.title}`}` : copy.title}</h4><span className="ln" /></div>
      {showForm ? (
        <>
          <label className="rs-label" htmlFor={id("name")}>Name</label>
          <input id={id("name")} className="rs-input" data-atlas-key-name data-provider={provider} value={shownName} maxLength={NAME_MAX}
            spellCheck={false} placeholder="API key"
            onChange={(e) => { setName(e.target.value); setErr(null); }} />
          <label className="rs-label" htmlFor={id("value")} style={{ marginTop: 10 }}>
            Your {provider === "atlas" ? "API key" : copy.title}
          </label>
          <input id={id("value")} className="rs-input" data-atlas-key-value type="password" value={val} spellCheck={false}
            placeholder="paste it here" autoComplete="off"
            onChange={(e) => { setVal(e.target.value); setErr(null); }}
            onKeyDown={(e) => { if (e.key === "Enter" && canSave) void save(); }} />
          {p.needsEndpoint && RUNPOD_WORKERS.map((w) => (
            <div key={w.id}>
              <label className="rs-label" htmlFor={id(`ep-${w.id}`)} style={{ marginTop: 10 }}>Endpoint id · {w.title}</label>
              <input id={id(`ep-${w.id}`)} className="rs-input rs-mono" data-key-endpoint={w.id} value={endpoints[w.id] ?? ""} spellCheck={false}
                placeholder="the endpoint's id (RunPod › Serverless)" autoComplete="off"
                onChange={(e) => { setEndpoints((m) => ({ ...m, [w.id]: e.target.value })); setErr(null); }}
                onKeyDown={(e) => { if (e.key === "Enter" && canSave) void save(); }} />
            </div>
          ))}
          {meta.active && (
            <div style={{ marginTop: 10 }}>
              <Check on={activate} onChange={setActivate}>{copy.activate}</Check>
            </div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center" }}>
            <Button size="sm" onClick={save} disabled={!canSave} data-atlas-key-save>
              {saving ? "Checking…" : "Save key"}
            </Button>
            {meta.active && (
              <Button size="sm" variant="ghost"
                onClick={() => { if (adding && onDone) onDone(); else { setForm(false); setVal(""); setName(null); setEndpoints({}); setErr(null); } }}>
                Cancel
              </Button>
            )}
            <a href={p.keyUrl} target="_blank" rel="noopener noreferrer" className="st-link" style={{ marginLeft: "auto" }} data-key-get>
              Get a key →
            </a>
          </div>
          {err && <div className="rs-hint bad">{err}</div>}
          <Hint>
            {`${copy.form} The key is checked, stored encrypted, and shown only as its name and last four characters from here on.`}
          </Hint>
        </>
      ) : (
        <>
          <div className="rs-costline" data-atlas-key-active={meta.active?.id} data-provider={provider}>
            <span className="n rs-mono">{meta.active?.name} ····{meta.active?.last4}</span>
            <span className="sp" />
            <span className="v">active</span>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 6, alignItems: "center" }}>
            <Button size="sm" variant="ghost" onClick={() => setForm(true)} data-atlas-key-add>Add a key</Button>
            <Link href={KEYS_HREF} className="st-link" onClick={() => onDone?.()} data-keys-settings>
              {others > 0 ? KEY_PANEL_COPY.switchOrManage(others + 1) : KEY_PANEL_COPY.manage}
            </Link>
          </div>
          <Hint>{copy.active}</Hint>
        </>
      )}
    </>
  );
}
