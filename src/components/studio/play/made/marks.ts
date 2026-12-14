"use client";

// AM2 (2026-12-14): the marks of the photos already made, from the bar's line (AlreadyMade.tsx, which knows them) to the
// bar's picture tiles (composer/PicsPanel.tsx, the one tile of every engine's panel): a photo's key → its mark. A small
// store, so no bar passes anything down. Empty with one photo, no character, or nothing made.

import { useSyncExternalStore } from "react";

export type TileMark = { outputs: number; title: string; open: () => void };
const NONE: ReadonlyMap<string, TileMark> = new Map();
let marks = NONE;
const listeners = new Set<() => void>();

/** the bar's marks now; returns what takes them away (unless others came since) */
export function putMarks(next: ReadonlyMap<string, TileMark>): () => void {
  const set = (m: ReadonlyMap<string, TileMark>) => {
    if (marks === m || (!marks.size && !m.size)) return;
    marks = m;
    for (const l of listeners) l();
  };
  set(next);
  return () => {
    if (marks === next) set(NONE);
  };
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useTileMark = (key: string | null): TileMark | null => useSyncExternalStore(subscribe, () => (key ? (marks.get(key) ?? null) : null), () => null);
