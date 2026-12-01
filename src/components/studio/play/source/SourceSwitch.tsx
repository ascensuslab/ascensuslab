"use client";

// The title row's part over the right side (CSW2 — the handoff's README 1 "New" and 2): the switch Output · Trending ·
// Saved · Her photos · Templates (segmented, 28 px, at the left edge of the right side; on the phone a row of tabs under
// the title), and Upload (the file picker; a file lands like a drop). `useRightSide` is what the right side shows: a
// source stays the last one used (per Studio) for a click on an empty place; Generate brings Output back.

import { useCallback, useRef, useState } from "react";
import { FIRST_SOURCE, SOURCES, isSourceKey, type SourceKey } from "@/lib/studio/source";
import type { StudioKind } from "@/lib/studio/play";
import type { HerThree } from "@/lib/studio/characterSwap";
import { useBar } from "./useBar";

const lastKey = (studio: StudioKind) => `studio-src:v1:${studio}:last`;
const readLast = (studio: StudioKind): Exclude<SourceKey, "output"> => {
  try {
    const v = window.localStorage.getItem(lastKey(studio));
    return isSourceKey(v) && v !== "output" ? v : FIRST_SOURCE;
  } catch {
    return FIRST_SOURCE;
  }
};

/** what the right side shows, and which of her three a pick in Her photos replaces (null = none) */
export function useRightSide(studio: StudioKind) {
  const [on, setOn] = useState<SourceKey>("output");
  const [herFor, setHerFor] = useState<keyof HerThree | null>(null);
  const last = useRef<Exclude<SourceKey, "output"> | null>(null);
  const show = useCallback(
    (k: SourceKey) => {
      setOn(k);
      if (k !== "her") setHerFor(null);
      if (k === "output") return;
      last.current = k;
      try {
        window.localStorage.setItem(lastKey(studio), k);
      } catch {
        // a private window: this visit only
      }
    },
    [studio],
  );
  return {
    on,
    show,
    showOutput: useCallback(() => show("output"), [show]),
    /** a click on an empty place: the last source used */
    showLast: useCallback(() => show(last.current ?? readLast(studio)), [show, studio]),
    herFor,
    /** a click on one of her three: Her photos, the pick replaces that one */
    pickHer: useCallback((k: keyof HerThree) => (show("her"), setHerFor(k)), [show]),
    doneHer: useCallback(() => setHerFor(null), []),
  };
}

export function SourceSwitch({ value, onPick }: { value: SourceKey; onPick: (k: SourceKey) => void }) {
  return (
    <div className="bp-seg src-switch" role="group" aria-label="The right side shows">
      {SOURCES.map((s) => (
        <button key={s.key} type="button" aria-pressed={s.key === value} className={s.key === value ? "on" : undefined} onClick={() => onPick(s.key)}>
          {s.label}
        </button>
      ))}
    </div>
  );
}

const upIcon = (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M8 10.5v-8M4.5 5.5 8 2l3.5 3.5M3 13.5h10" />
  </svg>
);

/** Upload: the file picker; each file is uploaded, then lands as a drop does */
export function UploadButton() {
  const bar = useBar();
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="bp-go ghost src-upload" onClick={() => file.current?.click()} title="A picture or a video from your computer, into the bar">
        {upIcon}
        Upload
      </button>
      <input
        ref={file}
        type="file"
        hidden
        multiple
        accept="image/*,video/*"
        onChange={(e) => {
          bar.addFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </>
  );
}
