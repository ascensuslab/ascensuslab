"use client";

// The Run sheet's presets (2026-10-07, slice U2; CHANGES.md "Run sheet (new)" → "Preset · none ▾" in the header and "Save
// as preset" — `.rs-dialog` 440 over a --scrim: "Save as preset" · Name · "values saved: 10 of 14 · the clip, the extra
// instruction, the seed and the hand-edited prompt stay empty" · "Shows under Presets in Workflows and in Run…, as “10 of
// 14 saved”." · Cancel · Save). The menu lists this workflow's presets (GET /api/workflows/presets?workflow=…, through
// the client cache); a pick fills the form with its values. Presentational + the two fetches.

import { useEffect, useRef, useState } from "react";
import type { PresetCard } from "@/lib/workflows/client";
import { RS_WORDS, presetButton } from "@/components/run/runSheetView";

export function PresetMenu({ name, presets, onPick }: {
  /** the preset in use (null = none) */
  name: string | null;
  /** this workflow's presets (null = not read yet) */
  presets: readonly PresetCard[] | null;
  onPick: (p: PresetCard | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  const words = presetButton(name);
  const lead = RS_WORDS.presetLead;
  return (
    <div className="rsh-presetw" ref={ref}>
      <button type="button" className="rsh-preset" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="k">{lead}</span>
        {words.slice(lead.length + 1)}
        <span className="v" aria-hidden>
          ▼
        </span>
      </button>
      {open && (
        <div className="st-pop rsh-pmenu" role="menu">
          <button type="button" role="menuitem" className={`rsh-pitem${name === null ? " on" : ""}`} onClick={() => {
              setOpen(false);
              onPick(null);
            }}>
            <span className="nm">{RS_WORDS.presetNone}</span>
            <span className="mt">the workflow’s defaults</span>
          </button>
          {(presets ?? []).map((p) => (
            <button key={p.id} type="button" role="menuitem" className={`rsh-pitem${p.name === name ? " on" : ""}`} onClick={() => {
                setOpen(false);
                onPick(p);
              }}>
              <span className="nm">{p.name}</span>
              {p.savedCount !== undefined && p.inputCount !== undefined && (
                <span className="mt num">
                  {p.savedCount} of {p.inputCount} saved
                </span>
              )}
            </button>
          ))}
          {presets && presets.length === 0 && <span className="rsh-pnone">No presets yet — Save as preset keeps these values.</span>}
        </div>
      )}
    </div>
  );
}

export function PresetDialog({ initialName, count, rest, foot, problem, busy, onCancel, onSave, hairline }: {
  initialName: string;
  /** "10 of 14" (mono) */
  count: string;
  /** " · the clip, … stay empty" */
  rest: string;
  foot: string;
  /** why it cannot be saved (presetValuesFor's refusal, the route's) */
  problem?: string | null;
  busy?: boolean;
  onCancel: () => void;
  onSave: (name: string) => void;
  /** the Hairline look (U3a — the Workflows screen's Save as preset, on the popup glass) */
  hairline?: boolean;
}) {
  const [name, setName] = useState(initialName);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);
  const ok = name.trim().length > 0 && name.trim().length <= 80 && !problem;
  return (
    <div className={`rsh-ov${hairline ? " hw-ov" : ""}`} onMouseDown={onCancel}>
      <div className={`rs-dialog rsh-dlg${hairline ? " hw-dlg hl-pop" : ""}`} role="dialog" aria-label={RS_WORDS.presetTitle} onMouseDown={(e) => e.stopPropagation()}>
        <span className="t">{RS_WORDS.presetTitle}</span>
        <label className="f">
          <span className="l">{RS_WORDS.presetName}</span>
          <input
            className="rsh-in"
            autoFocus
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && ok && !busy) onSave(name.trim());
            }}
          />
        </label>
        <span className="w">
          values saved: <span className="num c">{count}</span>
          {rest}
        </span>
        <span className="foot">{foot}</span>
        {problem && <span className="md-hint">{problem}</span>}
        <div className="row">
          <button type="button" className="rsh-cancel" onClick={onCancel}>
            {RS_WORDS.cancel}
          </button>
          <button type="button" className="rsh-dsave" aria-disabled={!ok || busy} onClick={() => ok && !busy && onSave(name.trim())}>
            {RS_WORDS.save}
          </button>
        </div>
      </div>
    </div>
  );
}
