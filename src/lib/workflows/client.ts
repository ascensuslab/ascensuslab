// Workflows — the BROWSER client of the run routes. One place for every fetch the Studio, the Playground, the run view,
// the Trending copy sheet and the Feed make, through the client cache (docs/INSTANT.md: `cachedFetch` + `invalidate` —
// reads are cached 15 s and shared across components; a write invalidates its prefix). Pure fetch + JSON; the route
// answers' shapes are the handlers' (`src/app/api/workflows/_lib/handlers.ts`). Client-safe (no node imports).
// The library (getLibrary) lists the built-in workflows and the user's presets; saved workflows no longer run.
"use client";

import { cachedFetch, invalidate } from "@/lib/clientCache";
import type { InputSpec, RunCost, RunCounts, RunStatus, RunView, WorkflowDefinition } from "@/lib/workflows/types";
import type { ProviderId } from "@/lib/providers";
import { offerUndo } from "@/lib/trash/undo";
import { PLAYGROUND_LIBRARY_URL, dropPlaygroundEarly, isLibraryListAnswer, takePlaygroundEarly } from "@/lib/early/playgroundEarly";
import { withSession } from "@/lib/studio/session";
import { joinSavedSeeds, savedSeedOf, type SavedSeed } from "@/lib/saved/rowsOfFiles";

type Obj = Record<string, unknown>;

export class WorkflowsApiError extends Error {
  status: number;
  errors?: { path: string; message: string }[];
  /** PK1: a 428's providers without a key (the run route's `missing`) */
  missing?: string[];
  constructor(status: number, message: string, errors?: { path: string; message: string }[], missing?: string[]) {
    super(message);
    this.name = "WorkflowsApiError";
    this.status = status;
    this.errors = errors;
    this.missing = missing;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => null)) as (Obj & { error?: string; errors?: { path: string; message: string }[] }) | null;
  if (!res.ok) {
    const missing = Array.isArray(body?.missing) ? (body.missing as unknown[]).filter((x): x is string => typeof x === "string") : undefined;
    throw new WorkflowsApiError(res.status, body?.error ?? `HTTP ${res.status}`, body?.errors, missing);
  }
  return body as T;
}
const json = (b: unknown) => JSON.stringify(b);

/** cache keys: one prefix per family, so a write invalidates exactly what it changed */
export const WF_KEYS = {
  library: "wf:library",
  nodes: (sel: string) => `wf:nodes:${sel}`,
  runs: "wf:runs",
  run: (id: string) => `wf:run:${id}`,
  presets: "wf:presets",
} as const;

// ── the library ─────────────────────────────────────────────────────────────────────────────────────────────
// The TYPES follow the handlers' answers (`card` / `stepsLine` / `presetView` / `runSummaryView` in _lib/handlers.ts): a
// card's steps carry NO `with` (GET /api/workflows/[id] has the definition), its outputs no `from`, its description may be
// null, `count` is per list; a preset carries `workflow` + `createdAt`.
/** one step as the library lists it (`stepsLine`): its fields are not here — only the ids it names as literals (the
 *  catalog model — an llm's too —, the GPU worker, the sub-workflow; absent when the field is a reference or not set) */
export type LibraryStep = {
  key: string; kind: string; title?: string; paid?: boolean; map?: string; when?: string | boolean;
  model?: string; worker?: string; workflow?: string;
};
/** an input as the workflow declares it (the whole InputSpec), `required` always a boolean */
export type LibraryInput = Omit<InputSpec, "required"> & { required: boolean };
export type LibraryOutput = { key: string; type?: string; label?: string };
export type LibraryCard = {
  ref: string; id: string | null; slug: string | null; name: string; version: number; readOnly: boolean; description: string | null;
  inputs: LibraryInput[]; steps: LibraryStep[]; outputs: LibraryOutput[];
  /** the row's (user · agent); "system" for a built-in — always served (optional for the goldens' hand-made cards).
   *  createdAt / updatedAt: a saved workflow's only */
  createdBy?: "user" | "agent" | "system"; createdAt?: string; updatedAt?: string;
  /** the top-level runs (a batch once) and the newest one's time; 0 / null = never run. Absent when they are not known
   *  (the stats read failed, or stopped at 20 000 runs before this one) — the library then counts its runs list;
   *  runs null = more than were read (lastRunAt still right) */
  runs?: number | null; lastRunAt?: string | null;
};
export type LibraryAnswer = {
  builtins: LibraryCard[]; workflows: LibraryCard[]; presets: PresetCard[];
  /** `workflows` is always empty (saved workflows no longer run); hiddenBuiltins always 0 */
  count: { builtins: number; hiddenBuiltins: number; workflows: number; presets: number };
  nodes?: NodeCard[];
};
export type PresetCard = {
  id: string; name: string;
  /** the workflow's ref: a saved one's id, or builtin:<slug> */
  workflow: string | null; workflowId: string | null; workflowSlug: string | null;
  values: Obj; characterId: string | null; createdAt: string; updatedAt: string;
  /** NOT in the route's answer (the library counts them from the workflow's inputs) */
  savedCount?: number; inputCount?: number;
};
/** `model.provider` (PV1): who serves the node's model — "atlas" · "openrouter" · "runpod" (src/lib/providers.ts) */
export type NodeCard = { kind: string; title: string; description?: string; adaptive?: boolean; model?: { id: string; name: string; vendor?: string; provider?: ProviderId } | null; inputs: Obj[]; outputs: { key: string; type: string }[]; problems?: string[]; note?: string };

/** the library (+ every step kind with `nodes`). PG-G1: the first read without the nodes takes the Playground document's
 *  early read when there is a clean one (lib/early/playgroundEarly.ts — only a /playground load starts it) */
export const getLibrary = (opts: { nodes?: boolean } = {}) =>
  cachedFetch<LibraryAnswer>(`${WF_KEYS.library}${opts.nodes ? ":nodes" : ""}`, () => (opts.nodes ? call(`/api/workflows?nodes=1`) : libraryRead()));
async function libraryRead(): Promise<LibraryAnswer> {
  const early = takePlaygroundEarly("library");
  const got = early ? await early.catch(() => null) : null;
  if (isLibraryListAnswer(got)) return got as LibraryAnswer;
  return call(PLAYGROUND_LIBRARY_URL);
}
/** a node's exact ports for a model / worker (the canvas redraws a node after a pick) */
export const getNodeShapes = (sel: { model?: string; worker?: string }) => {
  const q = new URLSearchParams({ nodes: "1", ...(sel.model ? { model: sel.model } : {}), ...(sel.worker ? { worker: sel.worker } : {}) });
  return cachedFetch<{ nodes: NodeCard[] }>(WF_KEYS.nodes(q.toString()), () => call(`/api/workflows?${q}`), { ttlMs: 10 * 60_000 });
};

// ── runs ────────────────────────────────────────────────────────────────────────────────────────────────────
/** CB2: `studio` = the Image Studio page that started it (params.studio — the Carousel engine's try) */
export type RunBody = { inputs?: Obj; items?: Obj[]; concurrency?: number; presetId?: string; characterId?: string | null; note?: string; stopAfter?: string; dryRun?: boolean; id?: string; studio?: Obj };
export type DryRunAnswer = { dryRun: true; workflow: Obj; inputs: Obj; items?: Obj[]; order: string[]; steps: Obj[]; estimate: { usd: number; llmUsd: number; paidUsd: number; estimated: boolean; items: number; steps: Obj[]; text: string } };
/** `children` = a batch's item count (the run view lists them) */
export type RunStartAnswer = { id: string; status: string; workflow: Obj; steps: Obj[]; counts: Obj; children?: number; estimate: Obj; woken: boolean };
// SS1: a Studio run (one with a `studio` stamp) carries the Studio session open when it is sent (lib/studio/session.ts)
export async function runWorkflow(idOrRef: string, body: RunBody): Promise<DryRunAnswer | RunStartAnswer> {
  const out = await call<DryRunAnswer | RunStartAnswer>(`/api/workflows/${encodeURIComponent(idOrRef)}/run`, { method: "POST", body: json(withSession(body)) });
  if (!body.dryRun) { invalidate("wf:runs"); invalidate("wf:run:"); }
  return out;
}
/** PV1 (2026-10-30): an UNSAVED definition run as is — the Playground's Run (a one-step workflow, oneStep.ts) — through
 *  POST /api/workflows/run-definition; `stamp` = the model it stands for + who serves it (params.model / .provider) */
export type RunDefinitionBody = Omit<RunBody, "presetId"> & { definition: WorkflowDefinition; stamp?: { model: string; provider: ProviderId }; blueprint?: Record<string, unknown>; studio?: Record<string, unknown> };
export async function runDefinition(body: RunDefinitionBody): Promise<DryRunAnswer | RunStartAnswer> {
  const out = await call<DryRunAnswer | RunStartAnswer>("/api/workflows/run-definition", { method: "POST", body: json(withSession(body)) });
  if (!body.dryRun) { invalidate("wf:runs"); invalidate("wf:run:"); }
  return out;
}
/** one run as GET /api/workflows/runs lists it (`runSummaryView`; a batch once — its children are in its view) */
export type RunSummary = {
  id: string; status: RunStatus;
  workflow: { ref: string | null; id: string | null; slug: string | null; name: string; version: number };
  itemCount: number | null; presetId: string | null; counts: RunCounts; cost: RunCost; error: string | null;
  note: string | null; source: string | null; characterId: string | null; stopAfter: string | null;
  createdAt: string; startedAt: string | null; finishedAt: string | null; updatedAt: string;
};
export const listRuns = (opts: { status?: string; limit?: number } = {}) => {
  const q = new URLSearchParams({ ...(opts.status ? { status: opts.status } : {}), ...(opts.limit ? { limit: String(opts.limit) } : {}) });
  return cachedFetch<{ runs: RunSummary[]; count: number }>(`${WF_KEYS.runs}:${q}`, () => call(`/api/workflows/runs${q.toString() ? `?${q}` : ""}`), { ttlMs: 5_000 });
};
export const getRun = (id: string) => cachedFetch<RunView>(WF_KEYS.run(id), () => call(`/api/workflows/runs/${encodeURIComponent(id)}`), { ttlMs: 3_000 });
/** Batch-fetch up to 60 RunViews in a single HTTP request (replaces N-request Promise.all(ids.map(getRun)) bursts). */
export async function getRunViews(ids: readonly string[]): Promise<Record<string, RunView>> {
  return (await readRunViews(ids, false)).views;
}
/** SV-seed (2026-12-14): a views hook's FIRST read only — getRunViews with `&saved=1`: the views, and the Saved tags'
 *  first paint of the done runs' files (lib/saved/rowsOfFiles.ts; null = the server read none). Polls and later reads
 *  are getRunViews. */
export function getRunViewsFirst(ids: readonly string[]): Promise<{ views: Record<string, RunView>; saved: SavedSeed | null }> {
  return readRunViews(ids, true);
}
async function readRunViews(ids: readonly string[], saved: boolean): Promise<{ views: Record<string, RunView>; saved: SavedSeed | null }> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return { views: {}, saved: null };
  const out: Record<string, RunView> = {};
  const seeds: (SavedSeed | null)[] = [];
  for (let i = 0; i < uniq.length; i += 50) {
    const chunk = uniq.slice(i, i + 50);
    const res = await call<{ views?: Record<string, RunView>; saved?: unknown }>(`/api/workflows/runs?views=1${saved ? "&saved=1" : ""}&ids=${encodeURIComponent(chunk.join(","))}`);
    if (res.views) Object.assign(out, res.views);
    if (saved) seeds.push(savedSeedOf(res.saved));
  }
  return { views: out, saved: joinSavedSeeds(...seeds) };
}
export async function cancelRun(id: string) { const out = await call<Obj>(`/api/workflows/runs/${encodeURIComponent(id)}`, { method: "DELETE" }); invalidate("wf:run"); return out; }
export async function continueRun(id: string) { const out = await call<Obj>(`/api/workflows/runs/${encodeURIComponent(id)}/continue`, { method: "POST", body: "{}" }); invalidate("wf:run"); return out; }

// ── presets ─────────────────────────────────────────────────────────────────────────────────────────────────
export const listPresets = (workflow?: string) => cachedFetch<{ presets: PresetCard[]; count: number }>(`${WF_KEYS.presets}:${workflow ?? ""}`, () => call(`/api/workflows/presets${workflow ? `?workflow=${encodeURIComponent(workflow)}` : ""}`));
export async function savePreset(body: { id?: string; workflow: string; name: string; values: Obj; characterId?: string | null }) { const out = await call<PresetCard>("/api/workflows/presets", { method: "POST", body: json(body) }); invalidate("wf:presets"); invalidate("wf:library"); dropPlaygroundEarly(["library"]); return out; }
export async function deletePreset(id: string) { const out = await call<Obj>(`/api/workflows/presets/${encodeURIComponent(id)}`, { method: "DELETE" }); invalidate("wf:presets"); invalidate("wf:library"); dropPlaygroundEarly(["library"]); offerUndo(out); return out; }
