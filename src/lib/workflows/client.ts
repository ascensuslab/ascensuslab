// Workflows — the BROWSER client of the UI routes (docs/WORKFLOWS.md §4 EF; the designer's handoff
// design/handoff-workflows-2026-10-07/CHANGES.md, 2026-10-07). One place for every fetch the library, the Run sheet, the
// run view, the editor and the Feed make, through the client cache (docs/INSTANT.md: `cachedFetch` + `invalidate` — reads are
// cached 15 s and shared across components; a write invalidates its prefix). Pure fetch + JSON; the route answers' shapes are
// the handlers' (`src/app/api/workflows/_lib/handlers.ts`). Client-safe (no node imports).
// The SYSTEM LIBRARY (RAW, 2026-10-07 — Daniel: "built-ins are templates … a system library of workflows; a user can delete
// them; you can save your own"; slice S4b): a system card carries `hidden`, `getLibrary({ hidden: true })` lists the hidden
// ones too (`count.hiddenBuiltins` says how many), `hideSystem` (DELETE builtin:<slug> — nothing is deleted, the card leaves
// this user's library) and `restoreSystem` (POST …/restore) answer the route's words; saving a system workflow (PATCH
// builtin:<slug>) answers the user's COPY (`saved: "copy"`, `copiedFrom`, the toast's `note`).
"use client";

import { cachedFetch, invalidate } from "@/lib/clientCache";
import type { InputSpec, RunCost, RunCounts, RunEstimate, RunStatus, RunView, WorkflowDefinition, WorkflowExport } from "@/lib/workflows/types";
import type { ProviderId } from "@/lib/providers";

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
  workflow: (id: string) => `wf:workflow:${id}`,
  nodes: (sel: string) => `wf:nodes:${sel}`,
  runs: "wf:runs",
  run: (id: string) => `wf:run:${id}`,
  presets: "wf:presets",
} as const;

// ── the library ─────────────────────────────────────────────────────────────────────────────────────────────
// The TYPES follow the handlers' answers (slice U1, 2026-10-07 — checked against `card` / `stepsLine` / `presetView` /
// `runSummaryView` in _lib/handlers.ts): a card's steps carry NO `with` (GET /api/workflows/[id] has the definition), its
// outputs no `from`, its description may be null, `count` is per list; a preset carries `workflow` + `createdAt`.
/** one step as the library lists it (`stepsLine`): its fields are not here — only the ids it names as literals (EF
 *  follow-up 2026-10-07: the catalog model — an llm's too —, the GPU worker, the sub-workflow; absent when the field is
 *  a reference or not set), so the chips and the price need no GET per card */
export type LibraryStep = {
  key: string; kind: string; title?: string; paid?: boolean; map?: string; when?: string | boolean;
  model?: string; worker?: string; workflow?: string;
};
/** an input as the workflow declares it (the whole InputSpec — EF follow-up 2026-10-07), `required` always a boolean */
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
  /** NOT served: the agent token's name when the agent wrote it ("mac") — the workflows table keeps no token (EF NOTES
   *  §Glue: a schema delta + the MCP's save_workflow stamping it) */
  createdVia?: string | null;
  /** a system card: this user has hidden it (listed only with `?hidden=1`) — absent on a saved workflow's card */
  hidden?: boolean;
};
export type LibraryAnswer = {
  builtins: LibraryCard[]; workflows: LibraryCard[]; presets: PresetCard[];
  /** builtins = the system cards in this answer; hiddenBuiltins = how many system workflows this user has hidden (listed
   *  or not) */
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

/** the library; `hidden` = the hidden system workflows listed too (their cards carry `hidden: true`) */
export const getLibrary = (opts: { nodes?: boolean; hidden?: boolean } = {}) => {
  const q = new URLSearchParams({ ...(opts.nodes ? { nodes: "1" } : {}), ...(opts.hidden ? { hidden: "1" } : {}) }).toString();
  return cachedFetch<LibraryAnswer>(
    `${WF_KEYS.library}${opts.nodes ? ":nodes" : ""}${opts.hidden ? ":hidden" : ""}`,
    () => call(`/api/workflows${q ? `?${q}` : ""}`),
  );
};
/** a node's exact ports for a model / worker (the canvas redraws a node after a pick) */
export const getNodeShapes = (sel: { model?: string; worker?: string }) => {
  const q = new URLSearchParams({ nodes: "1", ...(sel.model ? { model: sel.model } : {}), ...(sel.worker ? { worker: sel.worker } : {}) });
  return cachedFetch<{ nodes: NodeCard[] }>(WF_KEYS.nodes(q.toString()), () => call(`/api/workflows?${q}`), { ttlMs: 10 * 60_000 });
};

export type WorkflowAnswer = {
  ref: string; id: string | null; slug: string | null; name: string; version: number; readOnly: boolean;
  createdBy?: "user" | "agent" | "system"; createdAt?: string; updatedAt?: string;
  definition: WorkflowDefinition; steps: LibraryStep[];
  /** null when the stored definition no longer validates (then `problems`) */
  order: string[] | null; estimate: RunEstimate | null; problems: { path: string; message: string }[] | null; note?: string;
};
export const getWorkflow = (idOrRef: string) => cachedFetch<WorkflowAnswer>(WF_KEYS.workflow(idOrRef), () => call(`/api/workflows/${encodeURIComponent(idOrRef)}`));
/** a save's answer; a system workflow's (PATCH builtin:<slug>) is the user's COPY: `saved: "copy"`, `copiedFrom` =
 *  "builtin:<slug>", `note` = the toast ("Saved as a copy — Video · Wan 3.0 (yours).") */
export type SaveAnswer = {
  id: string; ref: string; slug: string; name: string; version: number;
  saved?: "new workflow" | "new version" | "copy"; copiedFrom?: string; note?: string;
};
export async function saveWorkflow(definition: WorkflowDefinition, id?: string): Promise<SaveAnswer> {
  const out = await (id
    ? call<SaveAnswer>(`/api/workflows/${encodeURIComponent(id)}`, { method: "PATCH", body: json({ definition }) })
    : call<SaveAnswer>("/api/workflows", { method: "POST", body: json({ definition }) }));
  invalidate("wf:library"); invalidate("wf:workflow:");
  return out;
}
/** the server's check of an unsaved definition: nothing saved (the editor's Validate) */
export type ValidateAnswer = { ok: boolean; problems: { path: string; message: string }[]; notes: { path: string; message: string }[]; order?: string[] };
export const validateWorkflow = (definition: WorkflowDefinition) => call<ValidateAnswer>("/api/workflows/validate", { method: "POST", body: json({ definition }) });
export async function archiveWorkflow(id: string) { const out = await call<{ id: string; archived: boolean }>(`/api/workflows/${encodeURIComponent(id)}`, { method: "DELETE" }); invalidate("wf:library"); invalidate("wf:workflow:"); return out; }
/** hide a system workflow for this user (DELETE builtin:<slug> — a marker, nothing deleted) → the route's words in `note`
 *  ("Video · Wan 3.0 is hidden — Show system workflows brings it back.") */
export async function hideSystem(ref: string) {
  const out = await call<{ ref: string; hidden: boolean; name: string; note: string }>(`/api/workflows/${encodeURIComponent(ref)}`, { method: "DELETE" });
  invalidate("wf:library"); invalidate("wf:workflow:");
  return out;
}
/** show a hidden system workflow again (POST builtin:<slug>/restore) → `restored` false when it was not hidden */
export async function restoreSystem(ref: string) {
  const out = await call<{ ref: string; restored: boolean; name: string }>(`/api/workflows/${encodeURIComponent(ref)}/restore`, { method: "POST", body: "{}" });
  invalidate("wf:library"); invalidate("wf:workflow:");
  return out;
}
export const exportUrl = (id: string) => `/api/workflows/export/${encodeURIComponent(id)}`;
export async function importWorkflow(file: WorkflowExport | string) { const out = await call<{ id: string; ref: string; slug: string; name: string; version: number }>("/api/workflows/import", { method: "POST", body: typeof file === "string" ? file : json(file) }); invalidate("wf:library"); return out; }

// ── runs ────────────────────────────────────────────────────────────────────────────────────────────────────
export type RunBody = { inputs?: Obj; items?: Obj[]; concurrency?: number; presetId?: string; characterId?: string | null; note?: string; stopAfter?: string; dryRun?: boolean; id?: string };
export type DryRunAnswer = { dryRun: true; workflow: Obj; inputs: Obj; items?: Obj[]; order: string[]; steps: Obj[]; estimate: { usd: number; llmUsd: number; paidUsd: number; estimated: boolean; items: number; steps: Obj[]; text: string } };
/** `children` = a batch's item count (the run view lists them) */
export type RunStartAnswer = { id: string; status: string; workflow: Obj; steps: Obj[]; counts: Obj; children?: number; estimate: Obj; advanced: boolean };
export async function runWorkflow(idOrRef: string, body: RunBody): Promise<DryRunAnswer | RunStartAnswer> {
  const out = await call<DryRunAnswer | RunStartAnswer>(`/api/workflows/${encodeURIComponent(idOrRef)}/run`, { method: "POST", body: json(body) });
  if (!body.dryRun) { invalidate("wf:runs"); invalidate("wf:run:"); }
  return out;
}
/** PV1 (2026-10-30): an UNSAVED definition run as is — the Playground's Run (a one-step workflow, oneStep.ts) — through
 *  POST /api/workflows/run-definition; `stamp` = the model it stands for + who serves it (params.model / .provider) */
export type RunDefinitionBody = Omit<RunBody, "presetId"> & { definition: WorkflowDefinition; stamp?: { model: string; provider: ProviderId } };
export async function runDefinition(body: RunDefinitionBody): Promise<DryRunAnswer | RunStartAnswer> {
  const out = await call<DryRunAnswer | RunStartAnswer>("/api/workflows/run-definition", { method: "POST", body: json(body) });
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
export async function cancelRun(id: string) { const out = await call<Obj>(`/api/workflows/runs/${encodeURIComponent(id)}`, { method: "DELETE" }); invalidate("wf:run"); return out; }
export async function continueRun(id: string) { const out = await call<Obj>(`/api/workflows/runs/${encodeURIComponent(id)}/continue`, { method: "POST", body: "{}" }); invalidate("wf:run"); return out; }
export async function nudgeRun(id: string) { return call<Obj>("/api/workflows/advance", { method: "POST", body: json({ id }) }); }

// ── presets ─────────────────────────────────────────────────────────────────────────────────────────────────
export const listPresets = (workflow?: string) => cachedFetch<{ presets: PresetCard[]; count: number }>(`${WF_KEYS.presets}:${workflow ?? ""}`, () => call(`/api/workflows/presets${workflow ? `?workflow=${encodeURIComponent(workflow)}` : ""}`));
export async function savePreset(body: { id?: string; workflow: string; name: string; values: Obj; characterId?: string | null }) { const out = await call<PresetCard>("/api/workflows/presets", { method: "POST", body: json(body) }); invalidate("wf:presets"); invalidate("wf:library"); return out; }
export async function deletePreset(id: string) { const out = await call<Obj>(`/api/workflows/presets/${encodeURIComponent(id)}`, { method: "DELETE" }); invalidate("wf:presets"); invalidate("wf:library"); return out; }
