"use client";

// The title row's part over the right side (CSW2 — the handoff's README 1 "New" and 2): the switch Output · Trending ·
// Saved · Library (SL1) · Her photos (CA1: Templates is a tab of Her photos now) (segmented, 28 px, at the left edge of the right side; on the phone a row of tabs under
// the title), wide (12-01 14:23Z, the owner: "a lot more width"; Upload is gone, "useless": a file dropped on the bar
// still lands). `useRightSide` is what the right side shows: a
// source stays the last one used (per Studio) for a click on an empty place; Generate brings Output back.

import { useCallback, useRef, useState } from "react";
import { FIRST_SOURCE, SOURCES, sourceKeyOf, type SourceKey } from "@/lib/studio/source";
import type { StudioKind } from "@/lib/studio/play";
import type { HerThree } from "@/lib/studio/characterSwap";

const lastKey = (studio: StudioKind) => `studio-src:v1:${studio}:last`;
const readLast = (studio: StudioKind): Exclude<SourceKey, "output"> => {
  try {
    const v = sourceKeyOf(window.localStorage.getItem(lastKey(studio)));
    return v && v !== "output" ? v : FIRST_SOURCE;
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

/** `value` null = none pressed (SS3: the session shown in full) */
export function SourceSwitch({ value, onPick }: { value: SourceKey | null; onPick: (k: SourceKey) => void }) {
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
