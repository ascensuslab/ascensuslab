// The Run sheet's store (the designer's handoff 2026-10-07, "Run sheet (new)": the ONLY manual runner — opened from the
// Feed header's "Run…", the lightbox's "Run again" / "Run with…", the library's Run, a run view's "Run again"). Fable wrote
// this contract first so every surface opens the same sheet; `RunSheet.tsx` renders it. No dependencies: a tiny external store.
"use client";

import { useSyncExternalStore } from "react";

export type RunSheetRequest = {
  /** `builtin:<slug>`, a saved workflow's id or slug, or `model:<catalog id>` (a model as a one-step workflow) */
  workflow: string;
  /** a preset to start from (its saved values) */
  presetId?: string;
  /** values to prefill (a lightbox's "Run again": the row's values; "Run with…": the media in the first input) */
  values?: Record<string, unknown>;
  /** a list staged already (Trending / History "Send n to Run") */
  items?: Record<string, unknown>[];
  /** where it was opened from (the toast's words) */
  source?: "feed" | "lightbox" | "library" | "run" | "editor";
};

type State = { isOpen: boolean; request: RunSheetRequest | null; lastRunId: string | null };
let state: State = { isOpen: false, request: null, lastRunId: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; emit(); };

export const runSheet = {
  open(request: RunSheetRequest) { set({ isOpen: true, request }); },
  close() { set({ isOpen: false }); },
  /** the sheet calls it after a run started (the toast "Run 7af6 started · Open") */
  started(runId: string) { set({ isOpen: false, lastRunId: runId }); },
  get: () => state,
};

export function useRunSheet(): State & { open: (r: RunSheetRequest) => void; close: () => void } {
  const s = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => state, () => state);
  return { ...s, open: runSheet.open, close: runSheet.close };
}
