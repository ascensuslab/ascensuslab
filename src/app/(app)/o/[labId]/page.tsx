// CT9 (2026-12-05, docs/changes/2026-12-05-ct9-open-output.md) — `/o/<labId>` (labId = `<generation uuid>:<media index>`,
// the Content Tracker's key for one output; the colon raw or %3A): the CT card's "Open in Ascensus Lab" lands here and is
// sent on to the page that already shows the output and how it was made (src/lib/ctExport/open.ts says which). No page
// of its own. Every read is the cookie-bound client (RLS: the account's own rows — what History reads with the browser
// client), so another account's id answers the standard not-found like a bad or unknown one. Signed out: the middleware
// sends every (app) page to /login first.

import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolveRunPath } from "@/components/history/run/resolveRun";
import { buildModel, type RunRowLite, type StepRowLite } from "@/components/runs/runModel";
import { barOutputPathOf, batchPathOf, fileOfRow, openWhereOf, readOpenLabId, runOutputPathOf, type OpenRow } from "@/lib/ctExport/open";

// what History's readers select (runs/useRunData RUN_COLS / STEP_COLS, history/useHistoryRuns BAR_COLS) — copied: those
// modules are client ones
const RUN_COLS =
  "id, workflow_id, workflow_slug, definition, inputs, items, concurrency, status, outputs, error, cost, params, stop_after, created_at, started_at, finished_at";
const STEP_COLS = "run_id, key, kind, map_index, status, attempt, outputs, generation_id, generation_ids, usd, error, started_at, finished_at";
const ROW_COLS = "id, status, mode, model, prompt, params, image_urls, error, created_at, character_id, endpoint, batch_id";
const PAGE = 1000;

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** a single run's item page for the file (its steps paged past PostgREST's 1,000-row clamp, as the run view reads them) */
async function runPath(sb: Supabase, runId: string, url: string): Promise<string | null> {
  const { data: head } = await sb.from("workflow_runs").select("id, parent_run_id").eq("id", runId).maybeSingle();
  const h = head as { id: string; parent_run_id: string | null } | null;
  if (!h) return null;
  if (h.parent_run_id) return resolveRunPath(h.id); // a batch's item → `/history/<parent>/c-NNN`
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

async function pathOf(labId: string): Promise<string | null> {
  const t = readOpenLabId(labId);
  if (!t) return null;
  const sb = await createClient();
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

export default async function OpenOutputPage({ params }: { params: Promise<{ labId: string }> }) {
  const { labId } = await params;
  const path = await pathOf(labId);
  if (!path) notFound();
  redirect(path);
}
