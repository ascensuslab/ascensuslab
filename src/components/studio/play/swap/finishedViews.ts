"use client";

// The run views the Studio reads back for its tries (useSwapViews, useSwapVideoViews) — the finished ones kept here.

import type { RunView } from "@/lib/workflows/types";

/** a run that can never change again (paused can go on) */
const final = (v: RunView) => v.status === "done" || v.status === "failed" || v.status === "cancelled";

/** ST-3 (OP3): the finished views (swap, describe, Krea 2, carousel, video swap), kept for the tab's life and shared by
 *  every mount (the Studio mounts the hooks more than once, and again on each visit) — a finished run never changes, so
 *  it is read once per tab, not per open */
const finished = new Map<string, RunView>();
export const keepFinished = (views: Record<string, RunView>) => {
  for (const [id, v] of Object.entries(views)) if (final(v)) finished.set(id, v);
  while (finished.size > 2000) finished.delete(finished.keys().next().value!);
};
export const finishedOf = (ids: readonly string[]): Record<string, RunView> => {
  const out: Record<string, RunView> = {};
  for (const id of ids) {
    const v = finished.get(id);
    if (v) out[id] = v;
  }
  return out;
};
export const forgetFinished = (id: string) => void finished.delete(id);
