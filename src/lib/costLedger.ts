// Costs' ONE money rule per generations row, and the ledger row built from it (docs/CREDITS.md; SR3, 2026-12-15 — moved
// out of useSpend.ts and CostsNext.tsx so the server can read it too). PURE, client- and server-safe: no React, no
// browser, no "use client". Read by
//   - the Costs page (CostsNext's useCostLedger: the browser's read → costRowOf per row → costsModel's words / its CSV),
//   - the chip and History (useSpend re-exports the row rules: rowUsd, isWanRow, …),
//   - Settings › Activity's runs export (lib/activityExportServer.ts: the service role's read → costRowOf per row → one
//     line per run, its Cost USD the sum of its rows' costUsdOf — the same number Costs adds up for the same rows).
// The rules (every cost is on the user's own keys — docs/PROVIDER_KEYS.md):
//   - a row's Atlas line (keyUsd) = an upscale's upscaleUsdOf (its params.atlasUsd, else seconds × the rate), else a Wan /
//     carousel / model-run row's params.atlasUsd, else 0;
//   - its OpenRouter line = the LLM money the row carries (a Wan row's params.analysisUsd; another row's analysisUsd +
//     promptMeta.usd — a carousel's reading, the swap writer's);
//   - its RunPod line = a swap's GPU seconds (rowUsd);
//   - an edit made in the lightbox spent nothing; a failed row costs nothing (the readers count completed rows only).

import { isCarouselRow } from "@/lib/carousel/types";
import { readUpscaleParams } from "@/lib/jobs";
import { isModelRunRow, readRunParams } from "@/lib/models/types";
import { isEditRow } from "@/lib/editedMediaModel";
import { DEFAULT_IMAGE_GPU_SEC, DEFAULT_VIDEO_GPU_SEC, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { upscaleOf, upscaleUsdOf } from "@/lib/upscaleView";
import { barWorkflowOf, stillOf } from "@/components/history/historyModel";
import type { CostRow } from "@/components/costs/costsModel";

// ── the row rules (were useSpend.ts's; it re-exports them) ──
export type SpendRow = {
  mode: string | null;
  prompt: string | null;
  params: Record<string, unknown> | null;
  image_urls: string[] | null;
};

// Every video generation carries a mode starting with "video" ("video", and the legacy "video-wan" / "video-scail").
// Match the prefix: a failed video-wan row has no output URL and no [video] in its prompt, so an exact match would
// price it as an image and drop it from History's Video filter.
export const VIDEO_MODE_PREFIX = "video";

export function isVideoRow(r: SpendRow): boolean {
  if (r.mode?.startsWith(VIDEO_MODE_PREFIX) || r.mode === "upscale") return true;
  if (r.prompt?.startsWith("[video]")) return true;
  // a model run says its kind (a pending / failed one has no output to tell it by)
  if (readRunParams(r.params)?.kind === "video") return true;
  const url = r.image_urls?.[0];
  return !!url && /\.(mp4|webm)(\?|$)/i.test(url);
}

type WithParams = { mode?: string | null; params?: Record<string, unknown> | null };
const posUsd = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** A Wan 3.0 generation (params.wan) — on the user's Atlas key. Also an upscale, a carousel slide (mode "carousel" /
 *  params.carousel) and a model run (mode "model" / params.run): params.atlasUsd is its own-key line, slide 1's
 *  params.analysisUsd the reading's app spend — never priced as RunPod. */
export function isWanRow(r: WithParams): boolean {
  return (
    !!r.params?.wan ||
    readUpscaleParams(r.params) !== null ||
    isCarouselRow({ mode: r.mode, params: r.params }) ||
    isModelRunRow({ mode: r.mode, params: r.params })
  );
}
/** Atlas's estimate for a Wan row's video: the user's own key, never app spend. */
export const wanAtlasUsd = (r: WithParams): number => posUsd(r.params?.atlasUsd);
/** Gemini's analysis before a Wan row (the app's OpenRouter key): app spend. */
export const wanAnalysisUsd = (r: WithParams): number => posUsd(r.params?.analysisUsd);

/** one row's APP $: exact when the webhook captured gpuSeconds, estimated otherwise. A Wan row's video is $0 here
 *  (the user's key) — its app spend is only the Gemini analysis before it, so History, the Costs ledger and totalUsd
 *  agree. LE5: an edit made in the lightbox (mode "edit") spent nothing — $0 (the Details show no Cost line). */
export function rowUsd(r: SpendRow): number {
  if (isEditRow(r)) return 0;
  if (isWanRow(r)) return wanAnalysisUsd(r);
  const sec = rowGpuSeconds(r.params);
  if (sec != null) return gpuUsd(sec);
  return gpuUsd(isVideoRow(r) ? DEFAULT_VIDEO_GPU_SEC : DEFAULT_IMAGE_GPU_SEC);
}

// ── the ledger row (was CostsNext.tsx's useCostLedger map) ──
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
/** a positive finite number, else 0 */
const posNum = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const VIDEO_RE = /\.(mp4|webm|mov)(\?|#|$)/i;

/** one generations row as the ledger reads it (LEDGER_GEN_COLS) */
export type LedgerGen = SpendRow & { id: string; created_at: string; batch_id?: string | null };
/** the workflow run a row came from (LEDGER_RUN_COLS; a batch child names its parent) */
export type LedgerRun = { id: string; parent_run_id: string | null; name: string | null; workflow_id: string | null; workflow_slug: string | null; characterId: string | null };
/** the account's characters by id and by lower-cased name (the avatar: the page's thumb; the server has none) */
export type LedgerCharacters = {
  byId: ReadonlyMap<string, { name: string; avatar: string | null }>;
  byName: ReadonlyMap<string, { id: string; name: string; avatar: string | null }>;
};

export const LEDGER_GEN_COLS = "id, mode, prompt, params, image_urls, created_at, batch_id";
export const LEDGER_RUN_COLS = "id, parent_run_id, name:definition->>name, workflow_id, workflow_slug, characterId:inputs->>characterId";

/** the run a row names (params.workflow.runId), "" = none */
export const ledgerRunIdOf = (g: { params?: Record<string, unknown> | null }): string => (isObj(g.params) && isObj(g.params.workflow) ? str(g.params.workflow.runId) : "");

/** the characters as the ledger looks them up */
export function ledgerCharactersOf(chars: readonly { id: string; name: string; avatar?: string | null }[]): LedgerCharacters {
  return {
    byId: new Map(chars.map((c) => [c.id, { name: c.name, avatar: c.avatar ?? null }])),
    byName: new Map(chars.map((c) => [c.name.toLowerCase(), { id: c.id, name: c.name, avatar: c.avatar ?? null }])),
  };
}

/** a Wan video's seconds: the bar's settings.duration, a model run's duration input (or what it sent) */
function wanSeconds(p: Obj): number | null {
  const set = isObj(p.settings) ? p.settings : {};
  const run = isObj(p.run) ? p.run : {};
  const ins = isObj(run.inputs) ? run.inputs : {};
  const sent = isObj(run.sent) ? run.sent : {};
  for (const v of [set.duration, ins.duration, sent.duration]) {
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}
const isWanVideo = (p: Obj): boolean => {
  if (p.wan) return true;
  const run = isObj(p.run) ? p.run : null;
  return !!run && run.kind === "video" && /^wan\b/i.test(str(run.name));
};

/** One completed generations row → the Costs ledger's row: its money per provider, its workflow's name (the run's, else
 *  the bar's), its character (the row's id, the run's, else a name matched to the account's characters), the group the
 *  peak caption counts it under (the run — a batch parent / a single run —, the old batch, else the row). */
export function costRowOf(g: LedgerGen, run: LedgerRun | undefined, chars: LedgerCharacters): CostRow {
  const p = isObj(g.params) ? g.params : {};
  const row = { mode: g.mode, prompt: g.prompt, params: g.params, image_urls: g.image_urls };
  const keyUsd = upscaleOf(row) ? (upscaleUsdOf(row) ?? 0) : isWanRow(row) ? wanAtlasUsd(row) : 0;
  // the rest is on the user's other keys — the LLM money a row carries (a Wan row's analysis, a
  // carousel's reading, the swap writer's) on OpenRouter, a swap's GPU seconds on RunPod
  const llmUsd = isWanRow(row) ? wanAnalysisUsd(row) : posNum(p.analysisUsd) + (isObj(p.promptMeta) ? posNum(p.promptMeta.usd) : 0);
  const gpuUsd = isObj(p.swap) ? rowUsd(row) : 0;
  const appUsd = llmUsd + gpuUsd;
  const bar = barWorkflowOf({ mode: g.mode, model: null, params: p });
  const job = isObj(p.job) ? p.job : {};
  const ch0 = Array.isArray(job.characters) && isObj(job.characters[0]) ? (job.characters[0] as Obj) : {};
  const runP = isObj(p.run) ? p.run : {};
  const cid = str(p.characterId) || str(runP.characterId) || run?.characterId || null;
  const cname = str(ch0.name) || str(runP.characterName) || null;
  const hitId = cid ? chars.byId.get(cid) : undefined;
  const hitName = !hitId && cname ? chars.byName.get(cname.toLowerCase()) : undefined;
  const c = hitId ?? hitName;
  const url = g.image_urls?.[0] ?? null;
  return {
    id: g.id,
    at: g.created_at,
    keyUsd,
    appUsd,
    byProvider: { atlas: keyUsd, openrouter: llmUsd, runpod: gpuUsd },
    workflow: run?.name || bar.name,
    workflowRef: run ? (run.workflow_id ?? run.workflow_slug) : bar.ref,
    characterId: hitName ? hitName.id : cid,
    character: c?.name ?? cname,
    avatar: c?.avatar ?? null,
    thumb: stillOf(url),
    group: run ? (run.parent_run_id ?? run.id) : (g.batch_id ?? g.id),
    video: !!url && VIDEO_RE.test(url),
    wan: isWanVideo(p) ? { seconds: wanSeconds(p), analysisUsd: wanAnalysisUsd(row) } : null,
  };
}

/** a ledger row's whole cost (every provider) — what Costs adds up */
export const costUsdOf = (r: Pick<CostRow, "keyUsd" | "appUsd">): number => r.keyUsd + r.appUsd;
