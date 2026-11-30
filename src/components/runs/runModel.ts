// The run view's PURE model (slice U3, 2026-10-07 — the designer's handoff design/handoff-workflows-2026-10-07/CHANGES.md
// "Run view" + `Run View.dc.html` 2c / 2d): one generic view for every workflow, built from the run's rows
// (workflow_runs + workflow_steps, read under RLS by useRunData) — never from a workflow-specific shape. Each item (a
// batch child; a single run = one item) gets one cell per step that takes time or money ("Who is who · Gemini 3.8 Flash
// ✓ 0:06", "Wan 3.0 2:41") — a free step none (FR below); the counts line, "about N min left",
// the cost block in each state (running · done · one run · nothing ran), the header's who-line and state line, the
// shared inputs and what an item has of its own. No React, no browser: scripts/runs-ui-golden.mts imports it as is.
// The provider is never named here (a cell names the step and its model — never an id).
// RAW (slice S4a, 2026-10-07 — docs/WORKFLOWS_RAW.md "Words"): an LLM step carries its OWN title ("Who is who · Gemini 3.8
// Flash"); consecutive LLM steps on one model fold to "Gemini 3.8 Flash × 2" in the chip line; a script step is free and
// instant (a helper, never shown — FR); the app's cost line names the LLM model; the switch that gates the analysis is said
// by its own label ("Analyze the clip with Gemini on"); an item's detail shows each call as sent and as answered
// (`itemCalls`, callView.ts). Old runs keep their snapshots' words ("LLM · Gemini 3.8 Flash" titles still read).
// FR (2026-10-07 — Daniel: "in the runs don't display if the node is free … anywhere … if it's free just don't display,
// if it costs display"): a free step (FREE_KINDS) has no cell, no card, no count — no "+8 ✓", no "+ 8 free"; a FAILED
// one keeps its cell and its card (its error — a failure is never hidden). chipLine still counts them (`free`, unprinted).
// A tiny app cost prints its first significant digit ("$0.0002 · app", never "$0.000"); a workflow of free steps only
// has no cost rows (freeOnly).

import type { RunCost, RunStatus, StepStatus, StepView, WorkflowDefinition } from "@/lib/workflows/types";
import { callView, scriptIo, type CallView, type JsonBox } from "@/components/runs/callView";
import { classicSize, isSizeField } from "@/lib/models/sizeClass";

export type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

// ── the rows as the view reads them (narrow selects; useRunData) ─────────────────────────────────────────────
export type RunRowLite = {
  id: string;
  status: RunStatus;
  workflow_id: string | null;
  workflow_slug: string | null;
  definition: WorkflowDefinition | null;
  inputs: Obj | null;
  items: Obj[] | null;
  concurrency: number | null;
  outputs: Obj | null;
  error: string | null;
  cost: Partial<RunCost> | null;
  params: Obj | null;
  stop_after?: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
};
export type KidRowLite = {
  id: string;
  item_index: number | null;
  inputs: Obj | null;
  status: RunStatus;
  error: string | null;
  cost: Partial<RunCost> | null;
  outputs: Obj | null;
  started_at: string | null;
  finished_at: string | null;
};
export type StepRowLite = {
  run_id: string;
  key: string;
  kind: string;
  map_index: number | null;
  status: StepStatus;
  attempt: number;
  outputs: Obj | null;
  generation_id: string | null;
  generation_ids: string[] | null;
  usd: number | string | null;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
};

/** one item of the run: a batch child, or the run itself */
export type RunItem = {
  index: number;
  runId: string;
  status: RunStatus;
  error: string | null;
  cost: RunCost;
  /** the values it ran with (a batch child's = the shared inputs + its own) */
  values: Obj;
  /** a batch item's own values (the parent's `items[i]`); {} for a single run */
  own: Obj;
  steps: StepView[];
  outputs: Obj | null;
  startedAt: string | null;
  finishedAt: string | null;
};

export type RunModel = {
  id: string;
  status: RunStatus;
  name: string;
  /** what the Run sheet / the routes take: a saved workflow's id, else `builtin:<slug>` / the slug */
  ref: string | null;
  def: WorkflowDefinition | null;
  inputs: Obj;
  batch: boolean;
  concurrency: number;
  cost: RunCost;
  error: string | null;
  outputs: Obj | null;
  stopAfter: string | null;
  params: Obj;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  items: RunItem[];
};

const ZERO_COST: RunCost = { estimatedUsd: 0, llmUsd: 0, paidUsd: 0 };
const costOf = (c: Partial<RunCost> | null | undefined): RunCost => ({
  estimatedUsd: num(c?.estimatedUsd),
  llmUsd: num(c?.llmUsd),
  paidUsd: num(c?.paidUsd),
});

// ── formatting ─────────────────────────────────────────────────────────────────────────────────────────────
/** "2:41" */
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
/** "$0.86" · a sub-cent figure keeps its third digit ("$0.009") · below a tenth of a cent its first significant digit
 *  ("$0.0002", FR — a call that cost something never reads "$0.000") · "$0.00" */
export function usd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "$0.00";
  if (n < 0.001) return `$${n.toFixed(Math.min(8, -Math.floor(Math.log10(n))))}`;
  return n < 0.01 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`;
}
/** "21:13" (the viewer's local time, 24 h) */
export function hhmm(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
export const shortRunId = (id: string | null | undefined): string => (id ? id.slice(0, 4) : "····");
const secsBetween = (a: string | null, b: string | null): number | null => {
  if (!a || !b) return null;
  const s = (Date.parse(b) - Date.parse(a)) / 1000;
  return Number.isFinite(s) && s >= 0 ? s : null;
};
/** a URL's file name, decoded */
export function fileOf(url: string): string {
  const last = url.split("#")[0].split("?")[0].split("/").pop() || "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// ── who pays (the node kinds; docs/WORKFLOWS.md §0) ───────────────────────────────────────────────────────────
/** the pure helpers and the scripts: instant and free — never shown (FR, 2026-10-07), unless one failed */
export const FREE_KINDS: ReadonlySet<string> = new Set(["measure", "template", "character", "script"]);
/** the user's key pays (the provider's rows; the first build's core.* wrappers kept for old runs) */
export const KEY_KINDS: ReadonlySet<string> = new Set(["model", "core.wan", "core.upscale", "core.carousel"]);
/** the LLM calls and the GPU worker — the app paid them until PK1 (2026-10-30); now the user's own OpenRouter / RunPod keys
 *  do. Kept apart only for the money (their cost is the step's own usd, or its outputs.usd — usdOnRow) */
export const APP_KINDS: ReadonlySet<string> = new Set(["llm", "gpu", "core.swap"]);
export type Payer = "key" | "app" | "none";
export const payerOf = (kind: string): Payer => (KEY_KINDS.has(kind) ? "key" : APP_KINDS.has(kind) ? "app" : "none");

// ── the steps, in the definition's order (store.ts runView's order, client-side) ─────────────────────────────
export function stepViewsOf(def: WorkflowDefinition | null, rows: readonly StepRowLite[]): StepView[] {
  const fromRow = (r: StepRowLite, title: string): StepView => ({
    key: r.key,
    kind: r.kind,
    title,
    status: r.status,
    attempt: r.attempt,
    mapIndex: r.map_index,
    generationId: r.generation_id,
    generationIds: r.generation_ids,
    usd: num(r.usd),
    error: r.error,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    outputs: r.outputs,
  });
  const byKey = new Map<string, StepRowLite[]>();
  for (const r of rows) {
    const list = byKey.get(r.key);
    if (list) list.push(r);
    else byKey.set(r.key, [r]);
  }
  const out: StepView[] = [];
  for (const s of def?.steps ?? []) {
    const title = s.title ?? s.key;
    const list = (byKey.get(s.key) ?? []).slice().sort((a, b) => (a.map_index ?? -1) - (b.map_index ?? -1));
    byKey.delete(s.key);
    if (!list.length) {
      out.push({ key: s.key, kind: s.kind, title, status: "pending", attempt: 0, mapIndex: null, generationId: null, generationIds: null, usd: 0, error: null, startedAt: null, finishedAt: null, outputs: null });
      continue;
    }
    for (const r of list) out.push(fromRow(r, title));
  }
  for (const list of byKey.values()) for (const r of list) out.push(fromRow(r, r.key));
  return out;
}

/** a step key's rows: its parent (a plain step's only row) and, for a map step, its children */
type StepGroup = { key: string; kind: string; title: string; status: StepStatus; parent: StepView | null; kids: StepView[] };
function groupSteps(steps: readonly StepView[]): StepGroup[] {
  const out: StepGroup[] = [];
  const at = new Map<string, StepGroup>();
  for (const s of steps) {
    let g = at.get(s.key);
    if (!g) {
      g = { key: s.key, kind: s.kind, title: s.title, status: s.status, parent: null, kids: [] };
      at.set(s.key, g);
      out.push(g);
    }
    if (s.mapIndex === null || s.mapIndex === undefined) {
      g.parent = s;
      g.status = s.status;
    } else g.kids.push(s);
  }
  for (const g of out) {
    if (g.parent || !g.kids.length) continue;
    const st = g.kids.map((k) => k.status);
    g.status = st.includes("failed") ? "failed" : st.includes("running") ? "running" : st.every((x) => x === "done" || x === "skipped") ? "done" : "pending";
  }
  return out;
}

// ── a step's name: its own title + its model ("Who is who · Gemini 3.8 Flash", "Wan 3.0") ───────────────────────
/** the kind words a title may lead with ("Model · Wan 3.0", "LLM · Gemini 3.8 Flash" — an old run's snapshot) — the model
 *  follows them */
const KIND_HEADS = new Set(["llm", "model", "gpu", "template", "measure", "character", "script"]);
const headedModel = (title: string): string | null => {
  const parts = title.split(" · ");
  return parts.length > 1 && KIND_HEADS.has(parts[0].trim().toLowerCase()) ? parts.slice(1).join(" · ").trim() || null : null;
};
const GATE_RE = /^\$inputs\.([A-Za-z_][\w-]*)$/;

/** the model id a step names: its `with.model` written as a literal, else the one its outputs report */
export function modelIdOf(def: WorkflowDefinition | null, key: string, outputs?: Obj | null): string | null {
  const ds = def?.steps.find((s) => s.key === key);
  const w = ds?.with?.model;
  if (typeof w === "string" && w && !w.startsWith("$")) return w;
  const o = outputs?.model ?? (isObj(outputs?.json) ? (outputs!.json as Obj).model : undefined);
  return typeof o === "string" && o ? o : null;
}

/** name = the step's own title (when it is not "<kind> · <model>"; an untitled step: the boolean input that gates it, by
 *  its label — "Analyze the clip with Gemini") ?? the model; model = the LLM's model when a title leads. A model / GPU
 *  step's own title IS its model's short name ("Wan 3.0", "Qwen 2.1"): the name alone. `names`: model id → its own name
 *  (the catalog's, through the routes) — used when the title does not carry the model. */
export function stepLabel(
  def: WorkflowDefinition | null,
  step: { key: string; kind: string; title?: string; outputs?: Obj | null },
  names: Readonly<Record<string, string>> = {},
): { name: string; model: string | null } {
  const ds = def?.steps.find((s) => s.key === step.key);
  const title = (ds?.title ?? step.title ?? step.key).trim() || step.key;
  const titleModel = headedModel(title);
  const headed = titleModel !== null;
  if (!headed && title !== step.key && step.kind !== "llm") return { name: title, model: null };
  let product: string | null = headed || title === step.key ? null : title;
  if (!product && typeof ds?.when === "string") {
    const m = GATE_RE.exec(ds.when);
    const input = m ? def?.inputs.find((i) => i.key === m[1]) : undefined;
    if (input && input.type === "boolean" && input.label) product = input.label;
  }
  const id = modelIdOf(def, step.key, step.outputs);
  const model = titleModel || (id ? names[id] ?? null : null);
  const name = product ?? model ?? title;
  return { name, model: product && model && product !== model ? model : null };
}

/** the model ids whose names the view must look up (an LLM step whose title does not carry its model; an untitled step) */
export function modelIdsToName(def: WorkflowDefinition | null, steps: readonly StepView[]): string[] {
  const ids = new Set<string>();
  for (const s of steps) {
    if (FREE_KINDS.has(s.kind)) continue;
    const ds = def?.steps.find((d) => d.key === s.key);
    const title = ds?.title ?? s.title ?? s.key;
    if (headedModel(title)) continue;
    if (s.kind !== "llm" && title !== s.key) continue;
    const id = modelIdOf(def, s.key, s.outputs);
    if (id) ids.add(id);
  }
  return [...ids].sort();
}
/** the model ids a chip line needs named (its LLM steps whose title does not carry the model) */
export function chipModelIds(def: WorkflowDefinition | null): string[] {
  const ids = new Set<string>();
  for (const s of def?.steps ?? []) {
    if (s.kind !== "llm" || headedModel((s.title ?? "").trim())) continue;
    const id = modelIdOf(def, s.key);
    if (id) ids.add(id);
  }
  return [...ids].sort();
}
/** an LLM step's model by name (its headed title's, else the catalog's through `names`) — null when not known yet */
export function llmModelName(def: WorkflowDefinition | null, step: { key: string; title?: string; outputs?: Obj | null }, names: Readonly<Record<string, string>> = {}): string | null {
  const ds = def?.steps.find((s) => s.key === step.key);
  const t = headedModel((ds?.title ?? step.title ?? "").trim());
  if (t) return t;
  const id = modelIdOf(def, step.key, step.outputs);
  return id ? (names[id] ?? null) : null;
}

// ── the step cells ───────────────────────────────────────────────────────────────────────────────────────────
export type CellTone = "done" | "run" | "fail" | "skip" | "queue";
export type Cell = {
  key: string;
  name: string;
  model: string | null;
  /** a map step: "×8" when done, "3/8" while it runs */
  count: string | null;
  tone: CellTone;
  /** "✓ 0:06" · "2:41" (running, live) · "✕ 0:05" · "skipped" · "" (queued) */
  time: string;
};

/** a step the engine cancelled because an earlier one failed reads "skipped" (it never ran); in a cancelled run,
 *  "cancelled" */
function timeWord(status: StepStatus, startedAt: string | null, finishedAt: string | null, now: number, runCancelled = false): { tone: CellTone; time: string } {
  const took = secsBetween(startedAt, finishedAt);
  switch (status) {
    case "done":
      return { tone: "done", time: took === null ? "✓" : `✓ ${fmtClock(took)}` };
    case "running":
      return { tone: "run", time: startedAt ? fmtClock((now - Date.parse(startedAt)) / 1000) : "" };
    case "failed":
      return { tone: "fail", time: took === null ? "✕" : `✕ ${fmtClock(took)}` };
    case "skipped":
      return { tone: "skip", time: "skipped" };
    case "cancelled":
      return { tone: "skip", time: runCancelled ? "cancelled" : "skipped" };
    default:
      return { tone: "queue", time: "" };
  }
}

/** one cell per step that takes time or money, and per FAILED free step; the other free steps have none (FR) */
export function cellsOf(
  steps: readonly StepView[],
  def: WorkflowDefinition | null,
  opts: { now?: number; names?: Readonly<Record<string, string>>; status?: RunStatus } = {},
): Cell[] {
  const now = opts.now ?? Date.now();
  const runCancelled = opts.status === "cancelled";
  const cells: Cell[] = [];
  for (const g of groupSteps(steps)) {
    if (FREE_KINDS.has(g.kind) && g.status !== "failed") continue;
    const lead = g.parent ?? g.kids[0];
    const label = stepLabel(def, { key: g.key, kind: g.kind, title: g.title, outputs: lead?.outputs ?? null }, opts.names);
    const started = g.parent?.startedAt ?? g.kids.map((k) => k.startedAt).filter(Boolean).sort()[0] ?? null;
    const ends = g.kids.map((k) => k.finishedAt).filter(Boolean).sort();
    const finished = g.parent?.finishedAt ?? ends[ends.length - 1] ?? null;
    const t = timeWord(g.status, started, finished, now, runCancelled);
    let count: string | null = null;
    if (g.kids.length) {
      const done = g.kids.filter((k) => k.status === "done").length;
      count = g.status === "running" ? `${done}/${g.kids.length}` : `×${g.kids.length}`;
    }
    cells.push({ key: g.key, name: label.name, model: label.model, count, ...t });
  }
  return cells;
}
/** a cell as one line (the golden's words; the DOM draws the same parts) */
export const cellText = (c: Cell): string =>
  [c.model ? `${c.name} · ${c.model}` : c.name, c.count, c.time].filter((x) => x).join(" ");

/** the rail's chip line from the definition: "Gemini 3.8 Flash × 2 → Wan 3.0" — one chip per step that takes time or
 *  money ("Who is who · Gemini 3.8 Flash"); CONSECUTIVE LLM steps on one model (the free steps between them do not
 *  count) fold into "<model> × n". `free`: how many free steps it left out — a count nothing prints (FR) */
export function chipLine(def: WorkflowDefinition | null, names: Readonly<Record<string, string>> = {}): { chips: string[]; free: number } {
  const items: { text: string; llm: string | null }[] = [];
  let free = 0;
  for (const s of def?.steps ?? []) {
    if (FREE_KINDS.has(s.kind)) {
      free++;
      continue;
    }
    const l = stepLabel(def, { key: s.key, kind: s.kind, title: s.title }, names);
    items.push({ text: l.model ? `${l.name} · ${l.model}` : l.name, llm: s.kind === "llm" ? llmModelName(def, s, names) : null });
  }
  const chips: string[] = [];
  for (let i = 0; i < items.length; ) {
    let j = i + 1;
    if (items[i].llm) while (j < items.length && items[j].llm === items[i].llm) j++;
    chips.push(j - i > 1 ? `${items[i].llm} × ${j - i}` : items[i].text);
    i = j;
  }
  return { chips, free };
}

// ── money (per item, then the run) ───────────────────────────────────────────────────────────────────────────
/** what an item spent: on the user's key (a done paid row's usd) and on the app (an LLM call — the step's usd, or
 *  its outputs.usd when the cost rides on the paid row: usdOnRow) — each counted once */
export function itemMoney(it: Pick<RunItem, "steps">): { keyUsd: number; appUsd: number } {
  let keyUsd = 0;
  let appUsd = 0;
  for (const g of groupSteps(it.steps)) {
    const rows = g.kids.length ? g.kids : g.parent ? [g.parent] : [];
    const payer = payerOf(g.kind);
    for (const r of rows) {
      const out = num(r.outputs?.usd);
      if (payer === "key") {
        if (r.status === "done") keyUsd += out;
      } else if (payer === "app") {
        appUsd += Math.max(num(r.usd), out);
      } else appUsd += num(r.usd);
    }
  }
  return { keyUsd: Math.round(keyUsd * 1e6) / 1e6, appUsd: Math.round(appUsd * 1e6) / 1e6 };
}

/** what an item spent on the user's keys (PK1: the media rows and the LLM / GPU steps alike) */
const spentOf = (m: { keyUsd: number; appUsd: number }) => m.keyUsd + m.appUsd;

/** a definition of free steps only (FR: its run shows no cost at all) */
export const freeOnly = (def: WorkflowDefinition | null): boolean => !!def && def.steps.length > 0 && def.steps.every((s) => FREE_KINDS.has(s.kind));
/** the payers a definition has (the cost block shows a line for each). PK1 (2026-10-30): every paid step — the media
 *  models, the LLM calls, the GPU — is on the user's own keys: one payer, "your key"; `app` is never true any more. */
export function payersOf(def: WorkflowDefinition | null): { key: boolean; app: boolean } {
  const kinds = (def?.steps ?? []).map((s) => s.kind);
  return { key: kinds.some((k) => KEY_KINDS.has(k) || APP_KINDS.has(k)), app: false };
}

// ── an item's state ──────────────────────────────────────────────────────────────────────────────────────────
export type ItemTone = "ok" | "run" | "wait" | "bad";
const isFailed = (s: RunStatus) => s === "failed";
const isLive = (s: RunStatus) => s === "running" || s === "queued" || s === "paused";

/** "● done" · "● running" · "● queued" · "● failed · nothing charged" (nothing spent on the key) */
export function itemStatus(it: Pick<RunItem, "status" | "steps">): { word: string; short: string; tone: ItemTone } {
  switch (it.status) {
    case "done":
      return { word: "done", short: "done", tone: "ok" };
    case "running":
      return { word: "running", short: "running", tone: "run" };
    case "paused":
      return { word: "paused", short: "paused", tone: "wait" };
    case "cancelled":
      return { word: "cancelled", short: "cancelled", tone: "wait" };
    case "failed":
      return { word: spentOf(itemMoney(it)) > 0 ? "failed" : "failed · nothing charged", short: "failed", tone: "bad" };
    default:
      return { word: "queued", short: "queued", tone: "wait" };
  }
}

/** the row's cost: "$0.80 · your key" done · "≈ $0.87 · your key" while it works · null failed / nothing spent */
export function itemCostWord(it: RunItem, def: WorkflowDefinition | null): string | null {
  const p = payersOf(def);
  const m = itemMoney(it);
  const who = p.key ? "your key" : "app";
  if (it.status === "done" || it.status === "cancelled") {
    const v = p.key ? spentOf(m) : m.appUsd;
    return v > 0 ? `${usd(v)} · ${who}` : null;
  }
  if (isLive(it.status)) {
    const est = it.cost.estimatedUsd;
    return est > 0 ? `≈ ${usd(est)} · ${who}` : null;
  }
  return null;
}

/** the item's failure, verbatim: the failed step's words, else the run's */
export function itemReason(it: Pick<RunItem, "status" | "error" | "steps">): string | null {
  if (it.status !== "failed" && it.status !== "cancelled") return null;
  const f = it.steps.find((s) => s.status === "failed" && s.error);
  return f?.error ?? it.error ?? null;
}

// ── the counts line, the bar, "about N min left" ─────────────────────────────────────────────────────────────
export type Counts = { total: number; done: number; running: number; queued: number; failed: number; cancelled: number; paused: number };
export function countsOf(items: readonly Pick<RunItem, "status">[]): Counts {
  const by = (s: RunStatus) => items.filter((i) => i.status === s).length;
  return { total: items.length, done: by("done"), running: by("running"), queued: by("queued"), failed: by("failed"), cancelled: by("cancelled"), paused: by("paused") };
}
/** "9 of 12 done · 1 running · 0 queued · 2 failed" (+ "paused" / "cancelled" when there are any) */
export function countWords(c: Counts): { n: string; label: string; tone: "on" | "" | "bad" }[] {
  const out: { n: string; label: string; tone: "on" | "" | "bad" }[] = [
    { n: `${c.done} of ${c.total}`, label: "done", tone: "on" },
    { n: String(c.running), label: "running", tone: "" },
    { n: String(c.queued), label: "queued", tone: "" },
    { n: String(c.failed), label: "failed", tone: c.failed ? "bad" : "" },
  ];
  if (c.paused) out.push({ n: String(c.paused), label: "paused", tone: "" });
  if (c.cancelled) out.push({ n: String(c.cancelled), label: "cancelled", tone: "" });
  return out;
}
export const countsLine = (c: Counts): string => countWords(c).map((w) => `${w.n} ${w.label}`).join(" · ");

/** the mean time of the DONE items × ⌈left ÷ concurrency⌉, in seconds — null until one is done or nothing is left
 *  (the batch monitor's rule, as built: wanEtaSec) */
export function etaSec(items: readonly Pick<RunItem, "status" | "startedAt" | "finishedAt">[], concurrency: number): number | null {
  const took = items.filter((i) => i.status === "done").map((i) => secsBetween(i.startedAt, i.finishedAt)).filter((s): s is number => s !== null);
  const left = items.filter((i) => isLive(i.status)).length;
  if (!took.length || left === 0) return null;
  const mean = took.reduce((a, b) => a + b, 0) / took.length;
  return mean * Math.ceil(left / Math.max(1, concurrency));
}
export const leftWords = (eta: number | null): string => (eta === null ? "about — left" : `about ${Math.max(1, Math.ceil(eta / 60))} min left`);

// ── the run's state ──────────────────────────────────────────────────────────────────────────────────────────
export const runIsLive = (m: Pick<RunModel, "status">): boolean => isLive(m.status);
/** failed before anything ran: the run failed, every item failed, and nothing was spent */
export function nothingRan(m: Pick<RunModel, "status" | "items">): boolean {
  if (m.status !== "failed" || !m.items.length || !m.items.every((i) => isFailed(i.status))) return false;
  return m.items.every((i) => {
    const x = itemMoney(i);
    return x.keyUsd === 0 && x.appUsd === 0;
  });
}
/** the banner's reason, verbatim: the first failed item's step words, else the run's */
export function runReason(m: Pick<RunModel, "error" | "items">): string | null {
  for (const it of m.items) {
    const r = itemReason(it);
    if (r) return r;
  }
  return m.error;
}

export type CostRow = { k: string; v: string; dim?: boolean };
/** what the app line of a batch's cost says: the LLM model when every app step is an LLM call on that one model
 *  ("Gemini 3.8 Flash"), "LLM" when they are LLM calls on several (or a model not named yet); null when the app also
 *  pays for something else (our GPU) — the line is then plain "app" */
export function appLineName(def: WorkflowDefinition | null, names: Readonly<Record<string, string>> = {}): string | null {
  const app = (def?.steps ?? []).filter((s) => APP_KINDS.has(s.kind));
  if (!app.length || app.some((s) => s.kind !== "llm")) return null;
  const models = [...new Set(app.map((s) => llmModelName(def, s, names)))];
  return models.length === 1 && models[0] ? models[0] : "LLM";
}
/** the rail's Cost block: running "so far · your key" · "when done ≈ $x"; done "your key" · "2 failed · nothing charged";
 *  one run "your key"; nothing ran "$0.00" — PK1 (2026-10-30): one payer, the user's keys (the LLM and GPU money
 *  included; the "app" line was theirs until then); none (no rows) for a workflow of free steps only (FR) */
export function costRows(m: RunModel, names: Readonly<Record<string, string>> = {}): CostRow[] {
  const p = payersOf(m.def);
  const money = m.items.map(itemMoney);
  const key = money.reduce((s, x) => s + x.keyUsd, 0);
  const app = money.reduce((s, x) => s + x.appUsd, 0);
  if (freeOnly(m.def)) return [];
  if (nothingRan(m)) return [...(p.key ? [{ k: "your key", v: "$0.00" }] : []), ...(p.app || !p.key ? [{ k: "app", v: "$0.00" }] : [])];
  const live = runIsLive(m);
  // the app line names the LLM model its calls ran on ("Gemini 3.8 Flash · app")
  const appName = appLineName(m.def, names);
  const rows: CostRow[] = [];
  // PK1: one payer — the user's keys carry the LLM / GPU money too (key + app)
  if (!m.batch) {
    if (p.key) rows.push({ k: "your key", v: usd(key + app) });
    if (p.app || !p.key) rows.push({ k: "app", v: usd(app) });
  } else {
    if (p.key) rows.push({ k: live ? "so far · your key" : "your key", v: usd(key + app) });
    if (p.app || !p.key) rows.push({ k: appName ? `${appName} · app` : "app", v: usd(app) });
  }
  if (live) {
    const projected = m.items.reduce((s, it, i) => {
      const spent = money[i].keyUsd + money[i].appUsd;
      return s + (isLive(it.status) ? Math.max(spent, it.cost.estimatedUsd) : spent);
    }, 0);
    rows.push({ k: "when done", v: `≈ ${usd(projected)}`, dim: true });
  } else {
    const failed = m.items.filter((i) => isFailed(i.status));
    if (failed.length && m.batch) {
      const charged = failed.reduce((s, it) => s + spentOf(itemMoney(it)), 0);
      rows.push({ k: `${failed.length} failed`, v: charged > 0 ? `${usd(charged)} charged` : "nothing charged", dim: true });
    }
  }
  return rows;
}

// ── the header ───────────────────────────────────────────────────────────────────────────────────────────────
/** what one item is: "clip" (a video input), "photo" (an image input), else "item" */
export function nounOf(def: WorkflowDefinition | null): "clip" | "photo" | "item" {
  for (const i of def?.inputs ?? []) {
    if (i.type === "video" || i.widget === "clip") return "clip";
    if (i.type === "image" || i.widget === "photo") return "photo";
  }
  return "item";
}
/** "Elena · 12 clips" · "Elena · 1 clip" · "12 clips" */
export const whoLine = (character: string | null, count: number, noun: string): string =>
  [character, plural(count, noun)].filter(Boolean).join(" · ");
/** "run 7af6 · running · started 21:13" */
export function stateParts(m: Pick<RunModel, "id" | "status" | "startedAt" | "createdAt">): { id: string; state: string; at: string } {
  return { id: shortRunId(m.id), state: m.status, at: hhmm(m.startedAt ?? m.createdAt) };
}
export const stateLine = (m: Pick<RunModel, "id" | "status" | "startedAt" | "createdAt">): string => {
  const p = stateParts(m);
  return `run ${p.id} · ${p.state} · started ${p.at}`;
};
/** "c-008" (clips) · "p-008" (photos) · "i-008" */
export const itemId = (index: number, noun: string): string => `${noun === "clip" ? "c" : noun === "photo" ? "p" : "i"}-${String(index + 1).padStart(3, "0")}`;

// ── an item's media, length, prompt ──────────────────────────────────────────────────────────────────────────
const MEDIA_RE = /\.(mp4|webm|mov|png|jpe?g|webp|gif)(\?|#|$)/i;
const VIDEO_RE = /\.(mp4|webm|mov)(\?|#|$)/i;
export type Media = { url: string; video: boolean; poster: string | null };
const asMedia = (url: string, poster: string | null = null): Media => ({ url, video: VIDEO_RE.test(url), poster });
const firstUrl = (v: unknown): string | null => {
  if (typeof v === "string" && /^https?:\/\//.test(v) && MEDIA_RE.test(v)) return v;
  if (Array.isArray(v)) for (const x of v) { const u = firstUrl(x); if (u) return u; }
  return null;
};

/** the source the item started from: its own media input (a batch's per-item key), else the first media input */
export function sourceOf(def: WorkflowDefinition | null, values: Obj, own: Obj = {}): Media | null {
  const media = (def?.inputs ?? []).filter((i) => i.type === "video" || i.type === "image" || i.widget === "clip" || i.widget === "photo");
  const pick = media.find((i) => firstUrl(own[i.key])) ?? media.find((i) => firstUrl(values[i.key]));
  const u = pick ? firstUrl(own[pick.key]) ?? firstUrl(values[pick.key]) : null;
  return u ? asMedia(u) : null;
}

/** what the item made: its declared outputs (not those read from an input), else its last done step's media */
export function outputOf(def: WorkflowDefinition | null, it: Pick<RunItem, "outputs" | "steps">): Media | null {
  const poster = (() => {
    for (const s of it.steps) if (typeof s.outputs?.poster === "string") return s.outputs.poster as string;
    return null;
  })();
  if (it.outputs) {
    const declared = def?.outputs ?? [];
    const keys = declared.length ? declared.filter((o) => !o.from.startsWith("$inputs")).map((o) => o.key) : Object.keys(it.outputs);
    for (const k of keys) {
      const u = firstUrl(it.outputs[k]);
      if (u) return asMedia(u, VIDEO_RE.test(u) ? poster : null);
    }
  }
  for (let i = it.steps.length - 1; i >= 0; i--) {
    const s = it.steps[i];
    if (s.status !== "done" || !s.outputs || FREE_KINDS.has(s.kind)) continue;
    for (const k of ["video", "url", "image", "urls", "videos", "images", "graded"]) {
      const u = firstUrl(s.outputs[k]);
      if (u) return asMedia(u, typeof s.outputs.poster === "string" ? (s.outputs.poster as string) : null);
    }
  }
  return null;
}
/** every media file the item made (Download · zip) */
export function outputsOf(def: WorkflowDefinition | null, it: Pick<RunItem, "outputs" | "steps">): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    if (typeof v === "string" && /^https?:\/\//.test(v) && MEDIA_RE.test(v) && !out.includes(v)) out.push(v);
    else if (Array.isArray(v)) v.forEach(add);
  };
  if (it.outputs) {
    const declared = def?.outputs ?? [];
    const keys = declared.length ? declared.filter((o) => !o.from.startsWith("$inputs")).map((o) => o.key) : Object.keys(it.outputs);
    for (const k of keys) add(it.outputs[k]);
  }
  if (!out.length) {
    const m = outputOf(def, it);
    if (m) out.push(m.url);
  }
  return out;
}

/** the clip's length ("0:13"): a measure step's seconds */
export function lengthOf(it: Pick<RunItem, "steps">): string | null {
  for (const s of it.steps) {
    const sec = s.outputs?.seconds;
    if (s.kind === "measure" && typeof sec === "number" && sec > 0) return fmtClock(sec);
  }
  return null;
}

/** the prompt: the item's declared `prompt` output, else the last step that wrote one; `shipped` once a paid step
 *  took it (running, done, or failed after it started) */
export function promptOf(it: Pick<RunItem, "outputs" | "steps">): { text: string; shipped: boolean } | null {
  let text = str(it.outputs?.prompt);
  if (!text) for (const s of it.steps) if (s.status === "done" && typeof s.outputs?.prompt === "string" && s.outputs.prompt) text = s.outputs.prompt as string;
  if (!text) return null;
  const shipped = it.steps.some((s) => payerOf(s.kind) !== "none" && s.kind !== "llm" && (s.status === "done" || s.status === "running" || (s.status === "failed" && !!s.startedAt)));
  return { text, shipped };
}

// ── the item detail's step cards (one per step that takes time or money, and per FAILED free step — FR) ──
export type StepCard = { key: string; name: string; time: string; tone: CellTone; out: string };
function outWords(g: StepGroup, def: WorkflowDefinition | null, values: Obj, length: string | null): string {
  const o = (g.parent ?? g.kids[0])?.outputs ?? null;
  if (g.status === "skipped" || g.status === "cancelled") return "skipped";
  if (g.status !== "done" || !o) return g.status === "failed" ? "nothing charged" : g.status === "running" ? `running · started ${hhmm((g.parent ?? g.kids[0])?.startedAt)}` : "waiting";
  const payer = payerOf(g.kind);
  const rows = g.kids.length ? g.kids : g.parent ? [g.parent] : [];
  if (payer === "key") {
    const m = outputOf(def, { outputs: null, steps: rows });
    const kind = m ? (m.video ? "video" : "image") : "output";
    const res = str(values.resolution);
    const v = rows.reduce((s, r) => s + num(r.outputs?.usd), 0);
    return [rows.length > 1 ? `${rows.length} ${kind}s` : kind, m?.video ? length : null, res || null, `${usd(v)} · your key`].filter(Boolean).join(" · ");
  }
  if (payer === "app") {
    const v = rows.reduce((s, r) => s + Math.max(num(r.usd), num(r.outputs?.usd)), 0);
    const j = isObj(o.json) ? (o.json as Obj) : null;
    const what = j
      ? Object.keys(j).filter((k) => !["usd", "model", "tokens"].includes(k)).join(" · ")
      : typeof o.text === "string" && o.text
        ? "text"
        : m0(o);
    return [what || null, `${usd(v)} · your key`].filter(Boolean).join(" · "); // PK1: the LLM / GPU money is the user's key's
  }
  return "";
}
const m0 = (o: Obj): string => (firstUrl(o.url ?? o.urls ?? o.image ?? o.images ?? o.graded) ? "pictures" : "");
/** a failed free step's words: its error, verbatim (the first line) */
const errorWords = (g: StepGroup): string =>
  str((g.parent?.status === "failed" ? g.parent : g.kids.find((k) => k.status === "failed") ?? g.parent)?.error).split("\n")[0].trim() || "failed";
export function stepCards(
  it: Pick<RunItem, "steps" | "values" | "status">,
  def: WorkflowDefinition | null,
  opts: { now?: number; names?: Readonly<Record<string, string>> } = {},
): StepCard[] {
  const now = opts.now ?? Date.now();
  const runCancelled = it.status === "cancelled";
  const length = lengthOf(it);
  const cards: StepCard[] = [];
  /** the LLM cards just pushed on one model (a step in between — a free one too, though it has no card — ends it: the
   *  cards stay as the cells read) */
  let llmRun: { llm: string; g: StepGroup; t: { tone: CellTone; time: string } }[] = [];
  for (const g of groupSteps(it.steps)) {
    // a free step: no card (FR) — a failed one keeps its own, with its error
    if (FREE_KINDS.has(g.kind)) {
      llmRun = [];
      if (g.status !== "failed") continue;
      const lead = g.parent ?? g.kids[0];
      const l = stepLabel(def, { key: g.key, kind: g.kind, title: g.title, outputs: lead?.outputs ?? null }, opts.names);
      cards.push({ key: g.key, name: l.name, ...timeWord(g.status, g.parent?.startedAt ?? null, g.parent?.finishedAt ?? null, now, runCancelled), out: errorWords(g) });
      continue;
    }
    const lead = g.parent ?? g.kids[0];
    const l = stepLabel(def, { key: g.key, kind: g.kind, title: g.title, outputs: lead?.outputs ?? null }, opts.names);
    const started = g.parent?.startedAt ?? null;
    const t = timeWord(g.status, started, g.parent?.finishedAt ?? null, now, runCancelled);
    const llm = g.kind === "llm" ? llmModelName(def, { key: g.key, title: g.title, outputs: lead?.outputs ?? null }, opts.names) : null;
    const prev = llmRun.length ? cards[cards.length - 1] : null;
    // CONSECUTIVE LLM cards on one model (nothing between them) fold: "Gemini 3.8 Flash × 2"
    if (prev && llm && llmRun[0].llm === llm) {
      llmRun.push({ llm, g, t });
      const st = llmRun.map((x) => x.g.status);
      const status: StepStatus = st.includes("failed") ? "failed" : st.includes("running") ? "running" : st.every((x) => x === "done") ? "done" : st.every((x) => x === "skipped" || x === "cancelled") ? "skipped" : "pending";
      const starts = llmRun.map((x) => x.g.parent?.startedAt).filter((x): x is string => !!x).sort();
      const ends = llmRun.map((x) => x.g.parent?.finishedAt).filter((x): x is string => !!x).sort();
      const tt = timeWord(status, starts[0] ?? null, status === "running" ? null : ends[ends.length - 1] ?? null, now, runCancelled);
      cards[cards.length - 1] = { key: llmRun.map((x) => x.g.key).join("+"), name: `${llm} × ${llmRun.length}`, ...tt, out: llmRun.map((x) => outWords(x.g, def, it.values, length)).join(" · ") };
      continue;
    }
    llmRun = llm ? [{ llm, g, t }] : [];
    cards.push({ key: g.key, name: l.model ? `${l.name} · ${l.model}` : l.name, ...t, out: outWords(g, def, it.values, length) });
  }
  return cards;
}

// ── what went in, what came out (RAW — the item detail's folds) ───────────────────────────────────────────────
/** one call of an item: an LLM step's request + response (`call`), a script step's inputs → outputs (`io`) — in the
 *  steps' order; `title` = the step's own name ("Who is who", "Build the who-message"); the folds' words: `inLabel` "Who
 *  is who · what went in", `outLabel` "what came out", a script's `ioLabel` "Build the who-message · inputs → outputs" */
export type ItemCall = {
  key: string;
  kind: "llm" | "script";
  title: string;
  status: StepStatus;
  error: string | null;
  call: CallView | null;
  io: { inputs: JsonBox | null; outputs: JsonBox | null } | null;
  inLabel: string;
  outLabel: string;
  ioLabel: string;
};
export function itemCalls(
  it: Pick<RunItem, "steps">,
  def: WorkflowDefinition | null,
  names: Readonly<Record<string, string>> = {},
  inputs: Readonly<Record<string, Obj | null>> = {},
): ItemCall[] {
  const out: ItemCall[] = [];
  for (const g of groupSteps(it.steps)) {
    if (g.kind !== "llm" && g.kind !== "script") continue;
    const row = g.parent ?? g.kids[0] ?? null;
    const title =
      g.kind === "llm"
        ? stepLabel(def, { key: g.key, kind: g.kind, title: g.title, outputs: row?.outputs ?? null }, names).name
        : (def?.steps.find((s) => s.key === g.key)?.title ?? g.title ?? g.key);
    out.push({
      key: g.key,
      kind: g.kind,
      title,
      status: g.status,
      error: row?.error ?? null,
      call: g.kind === "llm" && row ? callView(row, (id) => names[id] ?? null) : null,
      io: g.kind === "script" && row ? scriptIo(row, inputs[g.key]) : null,
      inLabel: `${title} · what went in`,
      outLabel: "what came out",
      ioLabel: `${title} · inputs → outputs`,
    });
  }
  return out;
}

// ── shared inputs and what an item has of its own ────────────────────────────────────────────────────────────
type CharPick = { characterId?: string; outfitId?: string | null; refAssets?: Obj };
/** the run's character: the first person picked, else a character input, else the run's (a preset's) */
export function characterIdOf(inputs: Obj, params: Obj = {}): string | null {
  const list = inputs.characters;
  if (Array.isArray(list) && isObj(list[0]) && typeof (list[0] as CharPick).characterId === "string") return (list[0] as CharPick).characterId!;
  if (typeof inputs.characterId === "string" && inputs.characterId) return inputs.characterId;
  return typeof params.characterId === "string" ? params.characterId : null;
}
/** the character job a `character` step resolved (names, pictures, outfit, background) */
export function jobOf(steps: readonly StepView[]): Obj | null {
  for (const s of steps) if (s.kind === "character" && s.status === "done" && isObj(s.outputs?.job)) return s.outputs!.job as Obj;
  return null;
}
export const jobCharacterName = (job: Obj | null): string | null => {
  const c = Array.isArray(job?.characters) ? (job!.characters as Obj[])[0] : null;
  return c && typeof c.name === "string" && c.name ? c.name : null;
};
const picOf = (v: unknown): { url: string; name: string } | null => {
  if (!isObj(v) || typeof v.url !== "string" || !v.url) return null;
  return { url: v.url, name: str(v.name) || fileOf(v.url) };
};
/** the outfit / background the job used ({url, name}), null = the clip's own */
export const jobOutfit = (job: Obj | null) => picOf(Array.isArray(job?.characters) ? (job!.characters as Obj[])[0]?.outfit : null) ?? picOf(job?.outfit);
export const jobBackground = (job: Obj | null) => picOf(job?.background);

/** "face · body · expressions" + whether the picked versions are the defaults */
export function rolesOf(job: Obj | null, inputs: Obj): { roles: string; isDefault: boolean } {
  const c = Array.isArray(job?.characters) ? ((job!.characters as Obj[])[0] ?? null) : null;
  const roles = ["face", "body", "expressions", "head"].filter((r) => c && isObj(c[r]));
  const pick = Array.isArray(inputs.characters) && isObj(inputs.characters[0]) ? (inputs.characters[0] as CharPick) : null;
  const own = (pick && isObj(pick.refAssets) && Object.keys(pick.refAssets).length > 0) || (isObj(inputs.refAssets) && Object.keys(inputs.refAssets).length > 0);
  return { roles: roles.length ? roles.join(" · ") : "face · body · expressions", isDefault: !own };
}

const labelHead = (label: string | undefined, key: string): string => (label ? label.split(" · ")[0].trim() : key);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** "480p · auto · 9:16 · sound on · Analyze the clip with Gemini on": the choices, then the switches (a switch that is
 *  off is said only when it is on by default; the switch that gates the analysis keeps its own label, as written, and
 *  comes last) */
export function settingsLine(def: WorkflowDefinition | null, values: Obj): string {
  const choices: string[] = [];
  const toggles: string[] = [];
  const gates: string[] = [];
  for (const i of def?.inputs ?? []) {
    const v = values[i.key] !== undefined ? values[i.key] : i.default;
    if (i.type === "select") {
      // SZ1: a size or resolution reads its class ("768P" → "720p", "2160x2880" → "4K")
      if (v !== undefined && v !== null && v !== "") choices.push(isSizeField(i.key) ? (classicSize(v, /^\d{3,4}p/i.test(String(v).trim()) ? "video" : "image", i.key)?.label ?? String(v)) : String(v));
    } else if (i.type === "boolean") {
      const on = v === true;
      if (!on && i.default !== true) continue;
      const gate = i.widget === "enhance";
      const word = gate ? (i.label ?? i.key) : (i.label ?? i.key).toLowerCase();
      (gate ? gates : toggles).push(`${word} ${on ? "on" : "off"}`);
    }
  }
  return [...choices, ...toggles, ...gates].join(" · ");
}

/** the per-item key of a batch: the media input every item carries */
export function perItemKey(def: WorkflowDefinition | null, rawItems: readonly Obj[]): string | null {
  if (!rawItems.length) return null;
  const media = (def?.inputs ?? []).filter((i) => i.type === "video" || i.type === "image" || i.widget === "clip" || i.widget === "photo");
  return media.find((i) => rawItems.every((x) => x[i.key] !== undefined))?.key ?? null;
}

export type OwnBit = { key: string; label: string; outfit: boolean; text: string | null };
/** what an item has of its own (beside its source): "outfit" (a person's outfit differs), "notes", … */
export function ownOf(def: WorkflowDefinition | null, it: Pick<RunItem, "own">, shared: Obj, srcKey: string | null): OwnBit[] {
  const out: OwnBit[] = [];
  for (const [k, v] of Object.entries(it.own)) {
    if (k === srcKey || same(v, shared[k])) continue;
    const spec = def?.inputs.find((i) => i.key === k);
    if (k === "characters" && Array.isArray(v) && Array.isArray(shared[k])) {
      const a = v as CharPick[];
      const b = shared[k] as CharPick[];
      const onlyOutfit = a.length === b.length && a.every((p, i) => same({ ...p, outfitId: null }, { ...b[i], outfitId: null }));
      if (onlyOutfit) {
        out.push({ key: k, label: "outfit", outfit: true, text: null });
        continue;
      }
    }
    if (spec?.type === "outfit" || k === "outfitId") {
      out.push({ key: k, label: "outfit", outfit: true, text: null });
      continue;
    }
    out.push({ key: k, label: labelHead(spec?.label, k).toLowerCase(), outfit: false, text: typeof v === "string" ? v : null });
  }
  return out;
}

export type SharedRow = { label: string; text?: string; pic?: { url: string; name: string } | null; pics?: string[] };
/** the rail's Shared inputs below the character: Outfit · Background · the texts · the pictures · Settings */
export function sharedRows(def: WorkflowDefinition | null, values: Obj, job: Obj | null, srcKey: string | null): SharedRow[] {
  const rows: SharedRow[] = [];
  const inputs = def?.inputs ?? [];
  const hasPerson = inputs.some((i) => i.type === "character" || i.item === "character");
  if (hasPerson && (job || inputs.some((i) => i.type === "outfit"))) {
    const o = jobOutfit(job);
    rows.push({ label: "Outfit", pic: o, text: o ? undefined : "the clip’s" });
  }
  if (inputs.some((i) => i.type === "background")) {
    const b = jobBackground(job);
    rows.push({ label: "Background", pic: b, text: b ? undefined : "keep the clip’s" });
  }
  for (const i of inputs) {
    if (i.key === srcKey) continue;
    const v = values[i.key];
    if (i.type === "text" && typeof v === "string" && v.trim()) rows.push({ label: labelHead(i.label, i.key), text: v });
    if (i.type === "list" && i.item === "image" && Array.isArray(v)) {
      const pics = v.map((x) => (typeof x === "string" ? x : isObj(x) ? str(x.url) : "")).filter(Boolean);
      if (pics.length) rows.push({ label: labelHead(i.label, i.key), pics });
    }
  }
  const s = settingsLine(def, values);
  if (s) rows.push({ label: "Settings", text: s });
  return rows;
}

// ── build the model from the rows ────────────────────────────────────────────────────────────────────────────
export function refOf(run: Pick<RunRowLite, "workflow_id" | "workflow_slug">): string | null {
  return run.workflow_id ?? run.workflow_slug ?? null;
}
export function buildModel(run: RunRowLite, kids: readonly KidRowLite[], steps: readonly StepRowLite[]): RunModel {
  const def = run.definition && Array.isArray(run.definition.steps) ? run.definition : null;
  const inputs = isObj(run.inputs) ? run.inputs : {};
  const rawItems = Array.isArray(run.items) ? run.items.filter(isObj) : null;
  const byRun = new Map<string, StepRowLite[]>();
  for (const s of steps) {
    const l = byRun.get(s.run_id);
    if (l) l.push(s);
    else byRun.set(s.run_id, [s]);
  }
  const items: RunItem[] = rawItems
    ? kids
        .slice()
        .sort((a, b) => (a.item_index ?? 0) - (b.item_index ?? 0))
        .map((k) => {
          const i = k.item_index ?? 0;
          const own = rawItems[i] ?? {};
          return {
            index: i,
            runId: k.id,
            status: k.status,
            error: k.error,
            cost: costOf(k.cost),
            values: isObj(k.inputs) ? k.inputs : { ...inputs, ...own },
            own,
            steps: stepViewsOf(def, byRun.get(k.id) ?? []),
            outputs: isObj(k.outputs) ? k.outputs : null,
            startedAt: k.started_at,
            finishedAt: k.finished_at,
          };
        })
    : [
        {
          index: 0,
          runId: run.id,
          status: run.status,
          error: run.error,
          cost: costOf(run.cost),
          values: inputs,
          own: {},
          steps: stepViewsOf(def, byRun.get(run.id) ?? []),
          outputs: isObj(run.outputs) ? run.outputs : null,
          startedAt: run.started_at,
          finishedAt: run.finished_at,
        },
      ];
  return {
    id: run.id,
    status: run.status,
    name: def?.name ?? "Run",
    ref: refOf(run),
    def,
    inputs,
    batch: !!rawItems,
    concurrency: Math.max(1, num(run.concurrency) || 1),
    cost: { ...ZERO_COST, ...costOf(run.cost) },
    error: run.error,
    outputs: isObj(run.outputs) ? run.outputs : null,
    stopAfter: run.stop_after ?? null,
    params: isObj(run.params) ? run.params : {},
    createdAt: run.created_at,
    startedAt: run.started_at,
    finishedAt: run.finished_at,
    items,
  };
}

// ── what the Run sheet opens with ────────────────────────────────────────────────────────────────────────────
/** "Run again": the run's shared inputs (+ every item's own values for a batch) · "Retry n failed": only the failed
 *  ones · an item: its own values merged */
export function sheetValuesFor(m: RunModel, which: "all" | "failed"): { values: Obj; items?: Obj[] } {
  if (!m.batch) return { values: { ...m.inputs } };
  const pick = which === "failed" ? m.items.filter((i) => isFailed(i.status)) : m.items;
  return { values: { ...m.inputs }, items: pick.map((i) => ({ ...i.own })) };
}

/** the values a preset keeps: the run's shared inputs the definition declares (the per-item source stays empty) */
export function presetValuesOf(m: RunModel): { values: Obj; saved: number; of: number; empty: string[] } {
  const inputs = m.def?.inputs ?? [];
  const src = perItemKey(m.def, m.items.map((i) => i.own));
  const values: Obj = {};
  const empty: string[] = [];
  for (const i of inputs) {
    const v = m.inputs[i.key];
    if (i.key !== src && v !== undefined && v !== null && v !== "") values[i.key] = v;
    else empty.push(labelHead(i.label, i.key).toLowerCase());
  }
  return { values, saved: Object.keys(values).length, of: inputs.length, empty };
}

// ── the Runs list / History rows (the API's summary + a few definition bits) ────────────────────────────────
export type RunSummary = {
  id: string;
  status: RunStatus;
  workflow: { ref: string | null; id: string | null; slug: string | null; name: string; version: number };
  itemCount: number | null;
  counts: { items?: number; itemsDone?: number; itemsRunning?: number; itemsFailed?: number; itemsQueued?: number } & Obj;
  cost: Partial<RunCost> | null;
  error: string | null;
  note: string | null;
  source: string | null;
  characterId: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};
export const asSummaries = (rows: unknown): RunSummary[] => (Array.isArray(rows) ? (rows.filter(isObj) as unknown as RunSummary[]) : []);

/** a summary's items: "9 of 12 done · 2 failed" (a single run is one item) */
export function summaryCounts(r: RunSummary): { total: number; done: number; running: number; failed: number; line: string } {
  const c = r.counts ?? {};
  const total = r.itemCount ?? (typeof c.items === "number" ? c.items : 1);
  const batch = typeof c.items === "number";
  const done = batch ? num(c.itemsDone) : r.status === "done" ? 1 : 0;
  const running = batch ? num(c.itemsRunning) : r.status === "running" ? 1 : 0;
  const failed = batch ? num(c.itemsFailed) : r.status === "failed" ? 1 : 0;
  return { total, done, running, failed, line: `${done} of ${total} done${failed ? ` · ${failed} failed` : ""}` };
}
/** a summary's money: what it spent, or "≈ $x" while it works */
export function summaryCost(r: RunSummary): string {
  const c = costOf(r.cost);
  if (r.status === "running" || r.status === "queued" || r.status === "paused") return c.estimatedUsd > 0 ? `≈ ${usd(c.estimatedUsd)}` : "—";
  return usd(c.paidUsd + c.llmUsd);
}
export const summaryState = (r: RunSummary): string => `run ${shortRunId(r.id)} · ${r.status} · ${hhmm(r.startedAt ?? r.createdAt)}`;
