// CT9 `/o/<labId>`'s open mode: the output's page, read under the person's own rows (the cookie-bound client: RLS, the
// account's rows only, so another account's id answers null like an unknown one). Moved here from the page on 2026-12-13
// (OP9 (v), docs/changes/2026-12-13-op9-real-redirects.md): the route `/o/<labId>/go` (the middleware's rewrite of the
// open mode, a real 307) and the page (its fallback) both ask it. Reads only. SERVER ONLY.

import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveRunPathWith } from "@/components/history/run/resolveRun";
import { buildModel, type RunRowLite, type StepRowLite } from "@/components/runs/runModel";
import { barOutputPathOf, batchPathOf, fileOfRow, openWhereOf, readOpenLabId, runOutputPathOf, type OpenRow } from "@/lib/ctExport/open";

// what History's readers select (runs/useRunData RUN_COLS / STEP_COLS, history/useHistoryRuns BAR_COLS) — copied: those
// modules are client ones
const RUN_COLS =
  "id, workflow_id, workflow_slug, definition, inputs, items, concurrency, status, outputs, error, cost, params, stop_after, created_at, started_at, finished_at";
const STEP_COLS = "run_id, key, kind, map_index, status, attempt, outputs, generation_id, generation_ids, usd, error, started_at, finished_at";
const ROW_COLS = "id, status, mode, model, prompt, params, image_urls, error, created_at, character_id, endpoint, batch_id";
const PAGE = 1000;

type Supabase = SupabaseClient;

/** a single run's item page for the file (its steps paged past PostgREST's 1,000-row clamp, as the run view reads them) */
async function runPath(sb: Supabase, runId: string, url: string): Promise<string | null> {
  const { data: head } = await sb.from("workflow_runs").select("id, parent_run_id").eq("id", runId).maybeSingle();
  const h = head as { id: string; parent_run_id: string | null } | null;
  if (!h) return null;
  if (h.parent_run_id) return resolveRunPathWith(sb, h.id); // a batch's item → `/history/<parent>/c-NNN`
  const { data: run, error } = await sb.from("workflow_runs").select(RUN_COLS).eq("id", h.id).maybeSingle();
  if (error || !run) return `/history/${h.id}`;
  const r = run as unknown as RunRowLite;
  if (Array.isArray(r.items)) return `/history/${h.id}`;
  const steps: StepRowLite[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error: e } = await sb.from("workflow_steps").select(STEP_COLS).eq("run_id", h.id).order("created_at", { ascending: true }).range(from, from + PAGE - 1);
    if (e) return `/history/${h.id}`;
    steps.push(...((data ?? []) as unknown as StepRowLite[]));
    if (!data || data.length < PAGE) break;
  }
  return runOutputPathOf(buildModel(r, [], steps), url);
}

/** where `/o/<labId>`'s open mode sends the person (the page that shows the output and how it was made); null = not one
 *  of the account's outputs (an unknown, foreign, archived or bad id) */
export async function openTargetOf(sb: Supabase, labId: string): Promise<string | null> {
  const t = readOpenLabId(labId);
  if (!t) return null;
  const { data } = await sb.from("generations").select(ROW_COLS).eq("id", t.generation_id).is("archived_at", null).maybeSingle();
  const row = data as unknown as OpenRow | null;
  if (!row) return null;
  const url = fileOfRow(row, t.media_index);
  if (!url) return null;
  const where = openWhereOf(row);
  if (where.kind === "run") return runPath(sb, where.runId, url);
  if (where.kind === "batch") return batchPathOf(where.batchId);
  if (where.kind === "row") return barOutputPathOf([row], url);
  // a Studio carousel: its slides (History folds them into one entry, its id the first slide's)
  const { data: slides } = await sb
    .from("generations")
    .select(ROW_COLS)
    .eq("params->carousel->>id", where.key)
    .is("archived_at", null)
    .is("batch_id", null)
    .limit(200);
  const rows = ((slides ?? []) as unknown as OpenRow[]).filter((s) => openWhereOf(s).kind === "carousel");
  return barOutputPathOf(rows.some((s) => s.id === row.id) ? rows : [...rows, row], url);
}
