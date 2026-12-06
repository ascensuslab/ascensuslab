// CT9 (2026-12-05, docs/changes/2026-12-05-ct9-open-output.md) — `/o/<labId>`: the Content Tracker's card of a Lab
// output links here ("Open in Ascensus Lab"); the route (src/app/(app)/o/[labId]/page.tsx) reads the row under RLS and
// redirects to the page that already shows that output and how it was made. Pure, client-safe: the id, where a row
// lives, and the path — built with History's own rules (runViewModel.pagesOf for a run's item page, historyModel.runFromBar
// for an old bar row / a Studio carousel). scripts/ct-export-golden.mts section (r) pins it. CT10: `?ne=1` (openModeOf)
// renders the output's "Apply Native Export" page instead of redirecting (section (s)).
//   a workflow's row (params.workflow.runId)  → a batch child: resolveRun's `/history/<parent>/c-NNN` (the route);
//                                               a single run: `/history/<run>/<p|c-NNN>` (the item page), else `/history/<run>`
//   an old Bulk batch's row (batch_id)        → `/history?run=<batch>` (History's list, the batch opened)
//   a Studio carousel's slide / any other row → `/history?run=<lead row>&item=<p-NNN>` (the list, the lightbox on it), or
//                                               `/history?run=<row>` for a single output (the row opened in the list)

import { readLabId, type CtTarget } from "@/lib/ctExport/model";
import { carouselKeyOf, groupCarousels } from "@/components/carousel/carouselJobs";
import { pagesOf } from "@/components/history/run/runViewModel";
import { outputsOf, type RunModel } from "@/components/runs/runModel";
import { runFromBar, type BarGen } from "@/components/history/historyModel";

/** the Lab's public address (the CT card's link is `${LAB_ORIGIN}${openPathOf(labId)}`) */
export const LAB_ORIGIN = "https://www.ascensuslab.com";
/** `/o/<labId>` — the colon stays as is (a valid path character) */
export const openPathOf = (labId: string): string => `/o/${labId}`;
/** CT10: `/o/<labId>?ne=1` — the CT card's "Apply Native Export" link: the output's own small page (CtApplyNative) */
export const applyPathOf = (labId: string): string => `/o/${labId}?ne=1`;
/** CT10: the route's query → what it does: "apply" (`ne=1`: the page) or "open" (anything else: the redirect, as CT9) */
export function openModeOf(q: Record<string, string | string[] | undefined> | null | undefined): "apply" | "open" {
  const ne = q?.ne;
  const v = Array.isArray(ne) ? ne[0] : ne;
  return v === "1" ? "apply" : "open";
}

/** the route's segment → the output it names: the colon raw or URL-encoded (%3A), any case; null = not a labId */
export function readOpenLabId(seg: unknown): CtTarget | null {
  if (typeof seg !== "string" || seg.length > 200) return null;
  const raw = readLabId(seg.trim());
  if (raw) return raw;
  try {
    return readLabId(decodeURIComponent(seg).trim());
  } catch {
    return null;
  }
}

/** what the route reads of the generations row */
export type OpenRow = BarGen & { batch_id?: string | null };

/** the file the labId names: the row's image_urls[index] (the CT's media_index — ctExport/ui.ts fileIndexOf) */
export function fileOfRow(row: Pick<OpenRow, "image_urls">, index: number): string | null {
  const u = Array.isArray(row.image_urls) ? row.image_urls[index] : null;
  return typeof u === "string" && u ? u : null;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** where History keeps the row: its workflow run (the runner's stamp — jobs.ts workflowRunOf's rule), its old Bulk
 *  batch, its Studio carousel (the slides fold into one entry), else the row alone */
export type OpenWhere = { kind: "run"; runId: string } | { kind: "batch"; batchId: string } | { kind: "carousel"; key: string } | { kind: "row" };
export function openWhereOf(row: Pick<OpenRow, "params" | "batch_id">): OpenWhere {
  const w = isObj(row.params) && isObj(row.params.workflow) ? row.params.workflow : null;
  if (w && typeof w.runId === "string" && w.runId && typeof w.stepId === "string" && typeof w.key === "string") return { kind: "run", runId: w.runId.toLowerCase() };
  if (typeof row.batch_id === "string" && row.batch_id) return { kind: "batch", batchId: row.batch_id };
  const key = carouselKeyOf(row);
  return key ? { kind: "carousel", key } : { kind: "row" };
}

/** a single (not batch) run: the item page of the output the file is (the run view's own pages — p-003 is its 3rd
 *  file), the run alone when it has one file or the file is not among the item's outputs; a batch → its run page */
export function runOutputPathOf(m: Pick<RunModel, "id" | "def" | "batch" | "items" | "outputs">, url: string): string {
  const base = `/history/${m.id}`;
  if (m.batch || !m.items[0]) return base;
  const { segs } = pagesOf(m as RunModel);
  const k = outputsOf(m.def, m.items[0]).indexOf(url);
  return k >= 0 && segs[k] ? `${base}/${segs[k]}` : base;
}

/** an old bar row, or a carousel's slides (any order): History's entry for them (runFromBar — its id is the first
 *  slide's) with the lightbox on the file when the entry has several (`item` = the tile's p-NNN / c-NNN); null = none */
export function barOutputPathOf(rows: readonly OpenRow[], url: string): string | null {
  if (!rows.length) return null;
  const newest = rows.slice().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const { list, groups } = groupCarousels(newest);
  const slides = groups.get(list[0]!.id)?.slides ?? [list[0]!];
  const run = runFromBar(slides, () => 0);
  const base = `/history?run=${encodeURIComponent(run.id)}`;
  const tile = run.tiles.find((t) => t.state === "done" && t.url === url);
  const seg = tile?.displayId.split("/")[1];
  return seg ? `${base}&item=${encodeURIComponent(seg)}` : base;
}

/** an old Bulk batch's row → History's list with the batch opened */
export const batchPathOf = (batchId: string): string => `/history?run=${encodeURIComponent(batchId)}`;
