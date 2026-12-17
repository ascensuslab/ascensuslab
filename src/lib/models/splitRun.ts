// SP1 (2026-12-17 — Adam, via the owner's "fix": ticking or saving one picture of a GPT Image try made with N = 2 also
// ticked / saved the other one): a model run that made N > 1 outputs is N generations rows, ONE PER PICTURE. Select,
// Save, Trash, the Saved tags, the Lightbox's id and "Made from this" all work on rows, so each picture is now a row of
// its own and every one of them acts on that picture alone.
//   - the LEAD row (the run's own row, the one the step is linked to) keeps the first picture: image_urls = [output_0];
//     its params.run.outputs still lists EVERY output (the step's outputs — workflows/nodes/model.ts onSettle — read it),
//     params.split = { of: <lead id>, k: 0, n };
//   - picture k (1…n-1) = a SIBLING row: the lead's columns as they are (user, model, mode, prompt, character, run_id,
//     who started it, the storage folder), image_urls = [output_k], completed, no prediction id (the webhook and
//     reconcile find the lead by it, never a sibling), created k ms after the lead (a stable order, newest first like
//     the Studio's tiles), params.split = { of, k, n } and params.run.outputs = [output_k]. A sibling carries no money:
//     atlasUsd / analysisUsd / gpuSeconds dropped, promptMeta.usd 0, its run.estimate's usd 0 (the lead holds the run's
//     cost once — lib/costLedger.ts and the spend guards' SQL add up rows).
//   - its id is fixed by the lead's id and k (splitIdOf), so a second settle (the webhook and reconcile racing) or a
//     second backfill writes nothing new.
// Used by lib/wanSettle.ts (a model run's settle) and scripts/ops/split-n-rows.mts (the runs made before). Pure but for
// node:crypto (server and scripts only). `npm run split-run:golden`.

import { createHash } from "node:crypto";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** what a model run's settle mirrored, per output (lib/models/types.ts RunParams.outputs) */
export type SplitOutput = { url: string; contentType?: string; bytes?: number; nsfw?: boolean };
/** a generations row as read whole (select *) */
export type SplitRow = Obj & { id: string; created_at: string; params: unknown };
/** params.split */
export type SplitStamp = { of: string; k: number; n: number };

/** picture k's row id (k ≥ 1): fixed by the lead's id — a uuid shape (version nibble 8, RFC variant) */
export function splitIdOf(leadId: string, k: number): string {
  const h = createHash("sha256").update(`${leadId.toLowerCase()}:split:${k}`).digest("hex");
  const variant = ((parseInt(h[16], 16) & 3) | 8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** a row's params.split, when it is one picture of a split run */
export function readSplit(params: unknown): SplitStamp | null {
  const s = isObj(params) ? params.split : null;
  if (!isObj(s) || typeof s.of !== "string" || !Number.isInteger(s.k) || !Number.isInteger(s.n)) return null;
  return { of: s.of, k: s.k as number, n: s.n as number };
}

/** the money a sibling must not carry (the lead holds the run's cost once) */
function moneyless(params: Obj): Obj {
  const { atlasUsd: _a, analysisUsd: _b, gpuSeconds: _c, ...p } = params;
  void _a;
  void _b;
  void _c;
  if (isObj(p.promptMeta) && "usd" in p.promptMeta) p.promptMeta = { ...p.promptMeta, usd: 0 };
  return p;
}

/** The lead's write and the siblings' rows for a run whose settle made `outputs` (more than one); `at` = the settle's
 *  time (ISO). `row` = the lead as read whole; `params` = the lead's params as its terminal write sets them (the settle
 *  stamp and run.outputs = every output). null = nothing to split (one output, or a row already split). Pure. */
export function splitRowsOf(row: SplitRow, params: Obj, outputs: readonly SplitOutput[], at: string): { lead: { image_urls: string[]; params: Obj }; siblings: Obj[] } | null {
  const n = outputs.length;
  if (n < 2 || readSplit(row.params)) return null;
  const of = row.id.toLowerCase();
  const run = isObj(params.run) ? params.run : {};
  const lead = { image_urls: [outputs[0].url], params: { ...params, split: { of, k: 0, n } } };
  const created = Date.parse(row.created_at);
  const base: Obj = { ...row };
  for (const k of ["id", "image_urls", "provider_job_id", "completed_at", "params", "status", "error", "created_at"]) delete base[k];
  const siblings = outputs.slice(1).map((o, i): Obj => {
    const k = i + 1;
    const est = isObj(run.estimate) ? { ...run.estimate, usd: 0 } : run.estimate;
    return {
      ...base,
      id: splitIdOf(of, k),
      status: "completed",
      error: null,
      provider_job_id: null,
      image_urls: [o.url],
      completed_at: at,
      created_at: new Date((Number.isFinite(created) ? created : Date.parse(at)) + k).toISOString(),
      params: { ...moneyless(params), run: { ...run, outputs: [o], ...(est !== undefined ? { estimate: est } : {}) }, split: { of, k, n } },
    };
  });
  return { lead, siblings };
}

/** a done row's outputs as the settle recorded them (params.run.outputs), else its files — the backfill's source */
export function outputsOfRow(row: { image_urls?: unknown; params?: unknown }): SplitOutput[] {
  const run = isObj(row.params) && isObj(row.params.run) ? row.params.run : null;
  const files = Array.isArray(row.image_urls) ? row.image_urls.filter((u): u is string => typeof u === "string" && !!u) : [];
  const outs = run && Array.isArray(run.outputs) ? run.outputs.filter((o): o is SplitOutput => isObj(o) && typeof o.url === "string") : [];
  // the recorded outputs when they are the row's files, in their order; else the files alone
  return outs.length === files.length && outs.every((o, i) => o.url === files[i]) ? outs : files.map((url) => ({ url }));
}
