// The tries' states from the reads of useTries (OP8, 2026-12-07: the reads carry only what this needs — the
// result rows' `params.workflow.runId` / `.final` as `run_id` / `final`, no whole `params`). Pure.

import type { SupabaseClient } from "@supabase/supabase-js";
import { kindOfUrl } from "@/lib/blueprints/model";
import { missingColumn } from "@/lib/team";

/** `url` = the try's file (its first, when it made several). `urls` (PN1, 2026-12-17) = every file of a run's result row
 *  when it holds more than one — a model's N pictures from one press (GPT Image's N) — in order, `url` first; absent =
 *  `url` alone (one file, nothing yet, and every view read before PN1: openKept's tab copy). Read with tryFilesOf. */
export type TryView = { id: string; status: "working" | "done" | "failed"; url: string | null; urls?: string[]; kind: "image" | "video"; error: string | null };

/** PN1: every file a try made, in order (`urls`, else `url` alone); none while it works or when it failed. Pure. */
export const tryFilesOf = (v: Pick<TryView, "status" | "url" | "urls"> | null | undefined): string[] =>
  v?.status === "done" && v.url ? (v.urls?.length ? v.urls : [v.url]) : [];

/** a generations row as useTries reads it: `run_id` / `final` only on the rows found by their run */
export type TryRow = { id: string; status: string; image_urls: string[] | null; error: string | null; run_id?: string | null; final?: unknown };
export type TryRunRow = { id: string; status: string; error: string | null };

/** `all` (PN1): a run's result row holds only what the run made (a model's N pictures), so every file counts; a row
 *  that is a try of its own (OS2: an old output opened by its id — a swap's graded + raw pair, a Krea 2 final + raw)
 *  keeps its first, as before */
const viewOf = (id: string, r: TryRow, all = false): TryView => {
  const files = (r.image_urls ?? []).filter((u): u is string => typeof u === "string" && !!u);
  const url = files[0] ?? null;
  const status = r.status === "completed" && url ? "done" : r.status === "failed" ? "failed" : "working";
  return {
    id,
    status,
    url,
    ...(all && status === "done" && files.length > 1 ? { urls: files } : {}),
    kind: url ? kindOfUrl(url) : "image",
    error: status === "failed" ? (r.error ?? "The run failed.") : null,
  };
};

/** runs first (a run that failed before making a row), then a try that is a row of its own (OS2), then the rows of
 *  each run — a step's row (FG1 `final: false`) stands in for the result only when its run is done (or was not read)
 *  and no result row of the run is there.
 *  MS1 (2026-12-17, Adam: "generated a video with skeleton and it stopped"): before, a step's row stood in while its run
 *  still went on — Motion control's SAM 3 mask (Skeleton) made the try "done" with the mask as its video, its later
 *  steps read "Stopped", and useTries stopped reading it, so the real video (made 10 minutes later) never showed until
 *  a reload. A run that failed after a step's row stays failed (before, it showed the step's file as done). */
/** SP1: a split picture's place — its file's `…/output_<k>.<ext>` (lib/models/splitRun.ts: picture k of a run's N, every
 *  one in the lead's folder); null = not a model output's name */
const outputPlaceOf = (r: TryRow): { dir: string; k: number } | null => {
  const u = (r.image_urls ?? [])[0];
  const m = typeof u === "string" ? /^(.*)\/output_(\d+)\.[a-z0-9]+(?:[?#].*)?$/i.exec(u) : null;
  return m ? { dir: m[1], k: Number(m[2]) } : null;
};
/** SP1: the run's pictures when its result is split into a row per picture (two or more result rows whose files are
 *  output_<k> of ONE folder): one view over them, in k's order — `urls` = every picture made; a run with one result row
 *  (or rows of other names: another engine's) → null, read as before. Pure. */
function splitViewOf(id: string, finals: readonly TryRow[]): TryView | null {
  if (finals.length < 2) return null;
  const places = finals.map(outputPlaceOf);
  const dir = places[0]?.dir;
  if (!dir || places.some((p) => !p || p.dir !== dir)) return null;
  const views = finals.map((r, i) => ({ v: viewOf(id, r), k: places[i]!.k })).sort((a, b) => a.k - b.k);
  const done = views.filter((x) => x.v.status === "done");
  if (done.length) {
    // once each: between a split's two writes the lead may still hold every picture beside its new rows
    const files = [...new Set(done.flatMap((x) => tryFilesOf(x.v)))];
    return { id, status: "done", url: files[0], ...(files.length > 1 ? { urls: files } : {}), kind: done[0].v.kind, error: null };
  }
  return views.some((x) => x.v.status === "working") ? { id, status: "working", url: null, kind: "image", error: null } : views[0].v;
}

export function tryViewsOf(runs: readonly TryRunRow[], own: readonly TryRow[], rows: readonly TryRow[]): Record<string, TryView> {
  const out: Record<string, TryView> = {};
  const runStatus = new Map<string, string>();
  for (const r of runs) {
    runStatus.set(r.id, r.status);
    const ended = r.status === "failed" || r.status === "cancelled";
    out[r.id] = { id: r.id, status: ended ? "failed" : "working", url: null, kind: "image", error: ended ? (r.error ?? "The run failed.") : null };
  }
  for (const r of own) out[r.id] = viewOf(r.id, r);
  const withResult = new Set(rows.flatMap((r) => (r.run_id && r.final !== false ? [r.run_id] : [])));
  for (const r of rows) {
    const id = r.run_id;
    if (!id) continue;
    if (r.final === false) {
      const run = runStatus.get(id);
      if (withResult.has(id) || out[id]?.url || (run !== undefined && run !== "done")) continue;
    }
    out[id] = viewOf(id, r, r.final !== false);
  }
  // SP1: a run whose N pictures are a row each — one view over them
  const finals = new Map<string, TryRow[]>();
  for (const r of rows) if (r.run_id && r.final !== false) finals.set(r.run_id, [...(finals.get(r.run_id) ?? []), r]);
  for (const [id, list] of finals) {
    const v = splitViewOf(id, list);
    if (v) out[id] = v;
  }
  return out;
}

/** OP11 (2026-12-08): generations.run_id is the run id as a plain column (kept equal to params.workflow.runId by a
 *  trigger, indexed with user_id) — read by it; false once a database answered it has no such column (the page's life):
 *  then by the expression, as before. */
let runIdCol = true;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** a PostgREST list value, quoted as postgrest-js quotes `.in()`'s (a value with a comma or a parenthesis) */
const listValue = (v: string) => (/[,()]/.test(v) ? `"${v}"` : v);

/** The one generations read's rows, split as the two reads before OP9 (iii) gave them: a run's rows (run_id ∈ ids,
 *  exactly, as the text column compares) and the tries that are a row of their own (id ∈ ids, any case, as the uuid
 *  column compares; only the four columns that read carried). A row can be both. Order kept. Pure. */
export function splitTryRows(all: readonly TryRow[], ids: readonly string[]): { rows: TryRow[]; own: TryRow[] } {
  const runIds = new Set(ids);
  const ownIds = new Set(ids.filter((x) => UUID_RE.test(x)).map((x) => x.toLowerCase()));
  const rows = all.filter((r) => typeof r.run_id === "string" && runIds.has(r.run_id));
  const own = all
    .filter((r) => typeof r.id === "string" && ownIds.has(r.id.toLowerCase()))
    .map(({ id, status, image_urls, error }) => ({ id, status, image_urls, error }));
  return { rows, own };
}

/** OP9 (i): readTryViews' answer from rows already read for a SUPERSET of `ids` (the open's one call reads them for every
 *  strip id): the runs and the generations rows narrowed to `ids` exactly as the reads narrow them, then tryViewsOf.
 *  Order kept. No ids → {} (readTryViews reads nothing then). Pure. */
export function tryViewsOfRows(runs: readonly TryRunRow[], gens: readonly TryRow[], ids: readonly string[]): Record<string, TryView> {
  if (!ids.length) return {};
  const want = new Set(ids);
  const { rows, own } = splitTryRows(gens, ids);
  return tryViewsOf(runs.filter((r) => want.has(r.id)), own, rows);
}

/** the reads (useTries'; OP9 A2: the server's open read too) mapped by tryViewsOf. The browser reads under row
 *  security; the server passes `account` and every read is scoped to it (`user_id`): another account's id reads nothing.
 *  OP9 (iii), 2026-12-12: TWO reads, not three — the runs, and ONE generations read for both a run's rows (run_id ∈ ids)
 *  and the tries that are a row of their own (id ∈ ids), split by splitTryRows (each id ends up in the place it did).
 *  Only uuid-shaped ids go into the id part (any other would fail the whole read on the uuid column; before, it failed
 *  only the own rows' read, whose error was ignored). A database without generations.run_id: the three reads, as before. */
export async function readTryViews(db: SupabaseClient, ids: readonly string[], account?: string): Promise<Record<string, TryView>> {
  if (!ids.length) return {};
  const list = ids as string[];
  let runsQ = db.from("workflow_runs").select("id, status, error").in("id", list);
  if (account) runsQ = runsQ.eq("user_id", account);
  if (runIdCol) {
    const uuids = list.filter((x) => UUID_RE.test(x));
    const parts = [`run_id.in.(${list.map(listValue).join(",")})`, ...(uuids.length ? [`id.in.(${uuids.join(",")})`] : [])];
    let genQ = db.from("generations").select("id, status, image_urls, error, run_id, final:params->workflow->final").or(parts.join(","));
    if (account) genQ = genQ.eq("user_id", account);
    const [gens, runs] = await Promise.all([genQ, runsQ]);
    if (gens.error && missingColumn(gens.error, "run_id")) {
      runIdCol = false;
      return readTryViews(db, ids, account);
    }
    if (gens.error) throw new Error(gens.error.message);
    const { rows, own } = splitTryRows((gens.data ?? []) as unknown as TryRow[], list);
    return tryViewsOf((runs.data ?? []) as TryRunRow[], own, rows);
  }
  let rowsQ = db.from("generations").select("id, status, image_urls, error, run_id:params->workflow->>runId, final:params->workflow->final").in("params->workflow->>runId", list);
  let ownQ = db.from("generations").select("id, status, image_urls, error").in("id", list);
  if (account) {
    rowsQ = rowsQ.eq("user_id", account);
    ownQ = ownQ.eq("user_id", account);
  }
  const [rows, runs, own] = await Promise.all([rowsQ, runsQ, ownQ]);
  if (rows.error) throw new Error(rows.error.message);
  return tryViewsOf((runs.data ?? []) as TryRunRow[], (own.data ?? []) as TryRow[], (rows.data ?? []) as unknown as TryRow[]);
}
