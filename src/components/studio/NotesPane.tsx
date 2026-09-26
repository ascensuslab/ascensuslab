"use client";

// The Studio bar's Prompt view (Daniel, 2026-09-26): the Notes prompt enhance reads, not the full
// template. Top → bottom: the "Add a short description of what happens" checkbox (the Prompting
// sheet's own .st-check), "Notes · read by prompt enhance" + the textarea filling the height, and
// one hint line. The notes are the job's `goal` — the same field as the sheet's Notes (one state).
// Display only: prompt enhance runs on Generate exactly as before. The full prompt stays editable
// in the Prompting sheet (the gear).

import { useId } from "react";
import type { WanVideoState } from "@/components/studio/useWanVideo";

export default function NotesPane({ v }: { v: WanVideoState }) {
  const id = useId();
  const toggle = () => v.setDescribe(!v.describe);
  return (
    <div className="st-notespane">
      <span
        className={`st-check${v.describe ? " on" : ""}`}
        role="checkbox"
        aria-checked={v.describe}
        tabIndex={0}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            toggle();
          }
        }}
      >
        <i />
        Add a short description of what happens
      </span>
      <label className="st-label" htmlFor={id}>
        Notes · read by prompt enhance
      </label>
      <textarea
        id={id}
        className="st-ta grow"
        value={v.notes}
        placeholder="e.g. Replace the woman on the left. No makeup, no tattoos. She holds the bag."
        onChange={(e) => v.setNotes(e.target.value)}
      />
      <span className="st-hint">Full prompt: the gear next to Generate</span>
    </div>
  );
}
