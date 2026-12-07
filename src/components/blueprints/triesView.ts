// The tries' states from the three reads of useTries (OP8, 2026-12-07: the reads carry only what this needs — the
// result rows' `params.workflow.runId` / `.final` as `run_id` / `final`, no whole `params`). Pure.

import { kindOfUrl } from "@/lib/blueprints/model";

export type TryView = { id: string; status: "working" | "done" | "failed"; url: string | null; kind: "image" | "video"; error: string | null };

/** a generations row as useTries reads it: `run_id` / `final` only on the rows found by their run */
export type TryRow = { id: string; status: string; image_urls: string[] | null; error: string | null; run_id?: string | null; final?: unknown };
export type TryRunRow = { id: string; status: string; error: string | null };

const viewOf = (id: string, r: TryRow): TryView => {
  const url = r.image_urls?.find((u) => typeof u === "string" && !!u) ?? null;
  const status = r.status === "completed" && url ? "done" : r.status === "failed" ? "failed" : "working";
  return { id, status, url, kind: url ? kindOfUrl(url) : "image", error: status === "failed" ? (r.error ?? "The run failed.") : null };
};

/** runs first (a run that failed before making a row), then a try that is a row of its own (OS2), then the rows of
 *  each run — a step's row (FG1 `final: false`) stands in only until the result's row exists */
export function tryViewsOf(runs: readonly TryRunRow[], own: readonly TryRow[], rows: readonly TryRow[]): Record<string, TryView> {
  const out: Record<string, TryView> = {};
  for (const r of runs) {
    const ended = r.status === "failed" || r.status === "cancelled";
    out[r.id] = { id: r.id, status: ended ? "failed" : "working", url: null, kind: "image", error: ended ? (r.error ?? "The run failed.") : null };
  }
  for (const r of own) out[r.id] = viewOf(r.id, r);
  for (const r of rows) {
    const id = r.run_id;
    if (!id) continue;
    if (r.final === false && out[id]?.url) continue;
    out[id] = viewOf(id, r);
  }
  return out;
}
