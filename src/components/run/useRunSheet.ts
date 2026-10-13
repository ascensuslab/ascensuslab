// The Run sheet's store (the designer's handoff 2026-10-07, "Run sheet (new)": the ONLY manual runner — opened from the
// Feed header's "Run…", the lightbox's "Run again" / "Run with…", the library's Run, a run view's "Run again"). Fable wrote
// this contract first so every surface opens the same sheet. No dependencies: a tiny external store.
// Hairline (slice U3a, 2026-10-12 — CHANGES §8.9, HAIRLINE_PLAN D9): the sheet is RETIRED as the workflow runner. A
// request for a workflow becomes a HAND-OFF: RunHandoff.tsx sends the browser to the editor with its Run popover open
// (`editorUrl`: /workflows/<ref>?run=1[&preset=<id>]) and the editor takes the request's values / items from here
// (`takeHandoff`). A model (`model:<id>`) "opens" (isOpen) only until RunHandoff hands it to its Playground page (U4).
// U8 (2026-10-13): the sheet's own files are gone (the sheet, its frame, its clip list and its model sheet → RunHandoff); the
// store keeps its name and API (the editor and the Agent's reviews open through it). The openers are unchanged.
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

type State = { isOpen: boolean; request: RunSheetRequest | null; lastRunId: string | null; handoff: RunSheetRequest | null };
let state: State = { isOpen: false, request: null, lastRunId: null, handoff: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; emit(); };

/** a request for a workflow (not a model): the editor runs it */
export const isWorkflowRequest = (r: RunSheetRequest) => !r.workflow.startsWith("model:");
/** where a workflow's run opens: the editor with its Run popover (and the preset) */
export const editorUrl = (r: Pick<RunSheetRequest, "workflow" | "presetId">) =>
  `/workflows/${encodeURIComponent(r.workflow)}?run=1${r.presetId ? `&preset=${encodeURIComponent(r.presetId)}` : ""}`;

export const runSheet = {
  open(request: RunSheetRequest) {
    if (isWorkflowRequest(request)) set({ isOpen: false, request: null, handoff: request });
    else set({ isOpen: true, request });
  },
  /** the editor takes the hand-off meant for its workflow (once) */
  takeHandoff(workflow: string): RunSheetRequest | null {
    const h = state.handoff;
    if (!h || h.workflow !== workflow) return null;
    set({ handoff: null });
    return h;
  },
  close() { set({ isOpen: false }); },
  /** the sheet calls it after a run started (the toast "Run 7af6 started · Open") */
  started(runId: string) { set({ isOpen: false, lastRunId: runId }); },
  get: () => state,
};

export function useRunSheet(): State & { open: (r: RunSheetRequest) => void; close: () => void } {
  const s = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => state, () => state);
  return { ...s, open: runSheet.open, close: runSheet.close };
}
