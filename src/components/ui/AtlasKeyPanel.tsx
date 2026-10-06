"use client";

// The Atlas Cloud key dialog's body (BYOK, Phase Z3) — lifted out of the Carousels page
// (2026-09-24) for the Studio's Wan 3.0 tab; Wan 3.0 is its only product since 2026-09-26.
// Since 2026-09-26 an account holds several named keys, one active (docs/ATLAS_KEYS.md): this
// panel shows the ACTIVE key (name + ····last4) and ADDS keys — a name (default "Atlas key N")
// + the key, optionally made the active one. Renaming, switching and deleting keys live in
// Costs › Keys (KeysBox). POST /api/account/atlas-key; the full key is sent exactly once
// (validated server-side against Atlas, stored encrypted) and never displayed again — only its
// last four characters come back.
// 2026-10-06 (docs/MODELS.md §3 E — Daniel: "don't mention Atlas anywhere — we are Realstagram and Atlas just enables
// us"): no word here names the provider; the form's "Get a key →" link to its key page is the one place its
// address appears (GET_KEY_URL).

import { useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import { Check, Hint } from "@/components/ui/fields";
import { readKeyState, type KeyState } from "@/lib/atlasKeys";

/** What the shell's setter takes: the full KeyState, or the pre-2026-09-26 {set, last4} a
 *  blocked submit (428) still reports — `set: false` there = "the server has no active key". */
export type KeyMeta = { set: boolean; last4: string | null } & Partial<Omit<KeyState, "set" | "last4">>;

const NAME_MAX = 40; // = atlasKeyStore's ATLAS_KEY_NAME_MAX
/** Where a key is made — the one place the provider's address may appear (as a URL, never as a word). */
const GET_KEY_URL = "https://www.atlascloud.ai/console/api-keys";

const COPY = {
  form: "Wan 3.0 videos run on your own provider account — the app charges nothing for them.",
  active: "Wan 3.0 videos are billed to the active key — the app adds nothing on top.",
} as const;

/** "API key" for an account's first key, "API key N" after. */
export const defaultKeyName = (s: KeyState) => (s.keys.length === 0 ? "API key" : `API key ${s.keys.length + 1}`);

export default function AtlasKeyPanel({ meta, onChange, adding = false, activateDefault = true, onDone }: {
  meta: KeyState | null;
  onChange: (s: KeyState) => void;
  /** open straight on the add form (Costs › Keys "+ Add key") */
  adding?: boolean;
  /** the "Make it the active key" box's first state (the popover's Change: on; Costs' Add: off) */
  activateDefault?: boolean;
  /** after a key was added (the dialog closes), or the Costs link was followed */
  onDone?: () => void;
}) {
  const [form, setForm] = useState(adding);
  const [name, setName] = useState<string | null>(null); // null = the default, untouched
  const [val, setVal] = useState("");
  const [activate, setActivate] = useState(activateDefault);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (meta === null) return null; // still loading — don't flash the form

  const shownName = name ?? defaultKeyName(meta);
  const canSave = val.trim().length >= 8 && shownName.trim().length > 0 && !saving;

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/account/atlas-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: val.trim(), name: shownName.trim(), activate: meta.active ? activate : true }),
      });
      const body: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        const e = (body as { error?: unknown }).error;
        setErr(String(e ?? `could not save the key (${res.status})`));
        return;
      }
      const next = readKeyState(body);
      if (next) onChange(next);
      setVal("");
      setName(null);
      setForm(false);
      onDone?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const showForm = !meta.active || form;
  const others = meta.keys.filter((k) => !k.active).length;
  return (
    <>
      <div className="rs-grouphead"><h4>{showForm && meta.active ? "Add an API key" : "API key"}</h4><span className="ln" /></div>
      {showForm ? (
        <>
          <label className="rs-label" htmlFor="atlas-key-name">Name</label>
          <input id="atlas-key-name" className="rs-input" data-atlas-key-name value={shownName} maxLength={NAME_MAX}
            spellCheck={false} placeholder="API key"
            onChange={(e) => { setName(e.target.value); setErr(null); }} />
          <label className="rs-label" htmlFor="atlas-key-value" style={{ marginTop: 10 }}>
            Your API key
          </label>
          <input id="atlas-key-value" className="rs-input" data-atlas-key-value type="password" value={val} spellCheck={false}
            placeholder="paste it here" autoComplete="off"
            onChange={(e) => { setVal(e.target.value); setErr(null); }}
            onKeyDown={(e) => { if (e.key === "Enter" && canSave) void save(); }} />
          {meta.active && (
            <div style={{ marginTop: 10 }}>
              <Check on={activate} onChange={setActivate}>Make it the active key (new videos use it)</Check>
            </div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center" }}>
            <Button size="sm" onClick={save} disabled={!canSave} data-atlas-key-save>
              {saving ? "Checking…" : "Save key"}
            </Button>
            {meta.active && (
              <Button size="sm" variant="ghost"
                onClick={() => { if (adding && onDone) onDone(); else { setForm(false); setVal(""); setName(null); setErr(null); } }}>
                Cancel
              </Button>
            )}
            <a href={GET_KEY_URL} target="_blank" rel="noopener noreferrer" className="st-link" style={{ marginLeft: "auto" }} data-key-get>
              Get a key →
            </a>
          </div>
          {err && <div className="rs-hint bad">{err}</div>}
          <Hint>
            {`${COPY.form} The key is checked, stored encrypted, and shown only as its name and last four characters from here on.`}
          </Hint>
        </>
      ) : (
        <>
          <div className="rs-costline" data-atlas-key-active={meta.active?.id}>
            <span className="n rs-mono">{meta.active?.name} ····{meta.active?.last4}</span>
            <span className="sp" />
            <span className="v">active</span>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 6, alignItems: "center" }}>
            <Button size="sm" variant="ghost" onClick={() => setForm(true)} data-atlas-key-add>Add a key</Button>
            <Link href="/credits" className="st-link" onClick={() => onDone?.()}>
              {others > 0 ? `Switch or manage (${others + 1} keys) in Costs` : "Manage keys in Costs"}
            </Link>
          </div>
          <Hint>{COPY.active}</Hint>
        </>
      )}
    </>
  );
}
