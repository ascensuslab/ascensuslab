"use client";

// The pane right of the Studio bar's inputs (round 2 "4b", 2026-09-26 — CHANGES.md §3/§7 with
// Daniel's override A). A heading line with a small pill seg "Notes | Prompt" at its left
// (default Notes; the choice is kept per device in localStorage "rs.bar.pane" — the parent owns
// it so a blocked Generate can switch to Prompt), then:
//   Notes  — the "Add a short description of what happens" checkbox on the heading line; the body
//            is the Notes textarea (the job's `goal` — the same field as the gear sheet's Notes) with
//            "read by prompt enhance" (--text-3) in its bottom-right corner — the heading line has no
//            room for it at 1440 (the pane is ≈ 400 px).
//   Prompt — "click to edit" · spacer · mono count · Reset · Copy on the heading line; the body is
//            PromptText (--surface-2, radius 12, padding 10 12, 12/1.7, scrolls on its own): token
//            chips (the hovered input's lit), dotted Prompt-enhance runs, a click edits (the
//            per-video promptOverride), "hand-edited · this video only".
// Display only for the prompt's composition: prompt enhance runs on Generate exactly as before.

import { useId } from "react";
import PromptPane, { copyPrompt } from "@/components/studio/PromptPane";
import { PROMPT_MAX } from "@/components/bar/PromptText";
import type { WanVideoState } from "@/components/studio/useWanVideo";

export type PaneMode = "notes" | "prompt";
export const PANE_KEY = "rs.bar.pane";

export default function BarPane({ v, lit, mode, onMode }: {
  v: WanVideoState;
  lit: string[];
  mode: PaneMode;
  onMode: (m: PaneMode) => void;
}) {
  const id = useId();
  const toggle = () => v.setDescribe(!v.describe);
  const text = v.promptText;
  const edited = v.promptEdited;
  return (
    <div className={`st-barpane ${mode}`}>
      <div className="st-barpane-head">
        <span className="st-seg" role="tablist" aria-label="Notes or prompt">
          <button type="button" role="tab" aria-selected={mode === "notes"} className={mode === "notes" ? "on" : undefined} onClick={() => onMode("notes")}>
            Notes
          </button>
          <button type="button" role="tab" aria-selected={mode === "prompt"} className={mode === "prompt" ? "on" : undefined} onClick={() => onMode("prompt")}>
            Prompt
          </button>
        </span>
        {mode === "notes" ? (
          <span
            className={`st-check${v.describe ? " on" : ""}`}
            role="checkbox"
            aria-checked={v.describe}
            tabIndex={0}
            title="Add a short description of what happens"
            onClick={toggle}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                toggle();
              }
            }}
          >
            <i />
            <span className="t">Add a short description of what happens</span>
          </span>
        ) : (
          <>
            <span className="s" title="Edits apply to this video only">
              click to edit
            </span>
            {edited && <span className="ed">hand-edited · this video only</span>}
            <span className="st-spacer" />
            <span className="st-count">
              {text.length.toLocaleString("en-US")} / {PROMPT_MAX.toLocaleString("en-US")}
            </span>
            <button type="button" className="st-link" onClick={v.resetPrompt} disabled={!edited}>
              Reset
            </button>
            <button type="button" className="st-link" onClick={() => copyPrompt(text.replace(/\s+$/, ""))} disabled={!text}>
              Copy
            </button>
          </>
        )}
      </div>
      {mode === "notes" ? (
        <div className="st-barpane-notes">
          <textarea
            id={id}
            className="st-ta grow"
            value={v.notes}
            aria-label="Notes · read by prompt enhance"
            placeholder="e.g. Replace the woman on the left. No makeup, no tattoos. She holds the bag."
            onChange={(e) => v.setNotes(e.target.value)}
          />
          {/* the heading line has no room for it next to the seg and the checkbox (≈ 400 px at 1440) */}
          <label className="cap" htmlFor={id}>
            read by prompt enhance
          </label>
        </div>
      ) : (
        <PromptPane v={v} lit={lit} headless />
      )}
    </div>
  );
}
