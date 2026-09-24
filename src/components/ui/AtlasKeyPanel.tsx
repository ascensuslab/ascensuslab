"use client";

// The user's Atlas Cloud key (BYOK, Phase Z3) — lifted out of
// carousel/CarouselsNext.tsx (2026-09-24) so the studio's Wan 3.0 Video tab
// can use the same panel. Behaviour unchanged: GET/POST/DELETE
// /api/carousels/key; the full key is sent exactly once (validated
// server-side against Atlas, stored encrypted) and never displayed again —
// only its last four characters come back. `product` only picks the copy.

import { useState } from "react";
import Button from "@/components/ui/Button";
import { Hint } from "@/components/ui/fields";

export type KeyMeta = { set: boolean; last4: string | null };

const COPY = {
  carousels: {
    form: "Carousels run on your own Atlas Cloud account — the app charges nothing for them.",
    active: "Slides are billed by Atlas to this key — the app adds nothing on top.",
  },
  video: {
    form: "Wan 3.0 videos run on your own Atlas Cloud account — the app charges nothing for them.",
    active: "Wan 3.0 videos are billed by Atlas to this key — the app adds nothing on top.",
  },
} as const;

export default function AtlasKeyPanel({ meta, onChange, product = "carousels" }: {
  meta: KeyMeta | null;
  onChange: (m: KeyMeta) => void;
  /** which feature the copy talks about — the key itself is shared */
  product?: keyof typeof COPY;
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmRm, setConfirmRm] = useState(false);
  if (meta === null) return null; // still loading — don't flash the form

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/carousels/key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: val.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(String(body.error ?? `could not save the key (${res.status})`));
        return;
      }
      onChange({ set: true, last4: body.last4 ?? null });
      setEditing(false);
      setVal("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/carousels/key", { method: "DELETE" });
      if (res.ok) {
        onChange({ set: false, last4: null });
        setConfirmRm(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const showForm = !meta.set || editing;
  return (
    <>
      <div className="rs-grouphead"><h4>Atlas key</h4><span className="ln" /></div>
      {showForm ? (
        <>
          <label className="rs-label">{meta.set ? "New key" : "Your Atlas Cloud API key"}</label>
          <input className="rs-input" type="password" value={val} spellCheck={false}
            placeholder="paste it here"
            onChange={(e) => { setVal(e.target.value); setErr(null); }}
            onKeyDown={(e) => { if (e.key === "Enter" && val.trim().length >= 8 && !saving) void save(); }} />
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <Button size="sm" onClick={save} disabled={saving || val.trim().length < 8}>
              {saving ? "Checking…" : "Save key"}
            </Button>
            {meta.set && (
              <Button size="sm" variant="ghost"
                onClick={() => { setEditing(false); setVal(""); setErr(null); }}>
                Cancel
              </Button>
            )}
          </div>
          {err && <div className="rs-hint bad">{err}</div>}
          <Hint>
            {`${COPY[product].form} The key is checked with Atlas, stored encrypted, and shown only as its last four characters from here on.`}
          </Hint>
        </>
      ) : confirmRm ? (
        <div className="rs-conf">
          <b>Remove your Atlas key?</b>
          {/* the key is shared: carousels AND Wan 3.0 videos use it (2026-09-24) */}
          <span>Carousels and Wan 3.0 videos stop working until a key is saved again. Nothing else is affected.</span>
          <div className="two">
            <Button variant="ghost" onClick={() => setConfirmRm(false)}>Keep</Button>
            <Button variant="danger" onClick={remove} disabled={saving}>
              {saving ? "Removing…" : "Remove key"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="rs-costline">
            <span className="n rs-mono">ends in …{meta.last4 ?? "????"}</span>
            <span className="sp" />
            <span className="v">active</span>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Replace</Button>
            <Button size="sm" variant="quiet" onClick={() => setConfirmRm(true)}>Remove…</Button>
          </div>
          <Hint>{COPY[product].active}</Hint>
        </>
      )}
    </>
  );
}
