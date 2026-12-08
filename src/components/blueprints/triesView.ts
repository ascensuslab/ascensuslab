// The tries' states from the three reads of useTries (OP8, 2026-12-07: the reads carry only what this needs — the
// result rows' `params.workflow.runId` / `.final` as `run_id` / `final`, no whole `params`). Pure.

import type { SupabaseClient } from "@supabase/supabase-js";
import { kindOfUrl } from "@/lib/blueprints/model";
import { missingColumn } from "@/lib/team";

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

/** OP11 (2026-12-08): generations.run_id is the run id as a plain column (kept equal to params.workflow.runId by a
 *  trigger, indexed with user_id) — read by it; false once a database answered it has no such column (the page's life):
 *  then by the expression, as before. */
let runIdCol = true;

/** the three reads (useTries'; OP9 A2: the server's open read too) mapped by tryViewsOf. The browser reads under row
 *  security; the server passes `account` and every read is scoped to it (`user_id`): another account's id reads nothing. */
export async function readTryViews(db: SupabaseClient, ids: readonly string[], account?: string): Promise<Record<string, TryView>> {
  if (!ids.length) return {};
  const list = ids as string[];
  const byCol = runIdCol;
  let rowsQ = byCol
    ? db.from("generations").select("id, status, image_urls, error, run_id, final:params->workflow->final").in("run_id", list)
    : db.from("generations").select("id, status, image_urls, error, run_id:params->workflow->>runId, final:params->workflow->final").in("params->workflow->>runId", list);
  let runsQ = db.from("workflow_runs").select("id, status, error").in("id", list);
  let ownQ = db.from("generations").select("id, status, image_urls, error").in("id", list);
  if (account) {
    rowsQ = rowsQ.eq("user_id", account);
    runsQ = runsQ.eq("user_id", account);
    ownQ = ownQ.eq("user_id", account);
  }
  const [rows, runs, own] = await Promise.all([rowsQ, runsQ, ownQ]);
  if (rows.error && byCol && missingColumn(rows.error, "run_id")) {
    runIdCol = false;
    return readTryViews(db, ids, account);
  }
  if (rows.error) throw new Error(rows.error.message);
  return tryViewsOf((runs.data ?? []) as TryRunRow[], (own.data ?? []) as TryRow[], (rows.data ?? []) as unknown as TryRow[]);
}
