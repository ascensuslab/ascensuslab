// The Feed's queued cards (slice FQ1, 2026-10-25 — opus5-changes/2026-10-25-feed-queued/BRIEF.md; Daniel: "make it so it
// shows in feed even what's queued but has an indicator that it's not yet being generated, and if it fails on any of
// those steps it will then not display there anymore or show something"). PURE; no React, no browser —
// scripts/feed-ui-golden.mts (s) imports it as is.
// A workflow run writes its generations row only when its model step starts (nodes/model.ts startModelRun; a gpu step's
// row likewise): the LLM steps before it make none, so until FQ1 a run lived only in History for its first 20–90 s.
// Now the Feed draws ONE queued card per open run (a batch: per child item) about a character that has no row in the
// Feed yet:
//   - the data: GET /api/workflows/runs?open=1 (src/lib/workflows/openRuns.ts — the server compacts each run's definition
//     into its steps' words, so the browser never reads a definition: a built-in carries ≈ 100 KB of scripts) →
//     `OpenAnswer` { runs, defs, skip }; Realtime on workflow_runs + workflow_steps patches the statuses between reads
//     (applyRunRow / applyStepRow); a run the page does not know yet is read by id (`ids=`). useQueuedRuns holds it.
//   - which runs show (shownQueued): queued · running · paused, not a Studio Prepare that paused (its run stops after
//     `prompt` / `final` by design — the card leaves, as a run that ends without a row does), about a character, and no
//     row of that run among the Feed's rows (a row carries params.workflow.runId — the child's own id for a batch item).
//     The moment the model step's row lands the card is gone and the real running card stands in its place, under the
//     same React key (queuedKeyOf = `run:{runId}` / `run:{runId}:{itemIndex}` — feedItems gives the run's first row's
//     first output that key: no remount, no double).
//   - its foot line (queuedLineOf): `Queued` before a paid step ran; the paid step that runs, by its own words and its
//     model ("Who is who · Gemini 3.8 Flash", "Write the prompt · Gemini 3.8 Flash", "Wan 3.0" — the model-disclosure
//     rule; the hosts never named); a free step (measure, character, script, template — FR) is never named: the line
//     keeps the last paid step that finished, else `Queued`; paused → `Waiting for your review` + Open (→ History's run).
//     No price (free is never displayed; the run's quote lives in History).
//   - failed: the card leaves and ONE toast per run (a batch: per batch) `Run failed · {step label}` · Open
//     (→ /history/<run>) — only for a run this page showed a card for; cancelled: the card leaves, no toast.

import type { Job } from "@/lib/jobs";
import { feedRunOf } from "@/components/feed/jobsView";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** The words (FQ1 brief "Behaviour"). */
export const QUEUED_COPY = {
  queued: "Queued",
  paused: "Waiting for your review",
  open: "Open",
  failed: "Run failed",
} as const;

/** at most this many run ids a read asks by id (the route refuses more; the page asks for the newest) */
export const OPEN_IDS_MAX = 100;

/** a run that may still make its row */
export const OPEN_RUN_STATUSES = ["queued", "running", "paused"] as const;
export type OpenRunStatus = (typeof OPEN_RUN_STATUSES)[number];
export const isOpenRun = (s: string): s is OpenRunStatus => (OPEN_RUN_STATUSES as readonly string[]).includes(s);
const TERMINAL = new Set(["done", "failed", "cancelled"]);
export const isEndedRun = (s: string): boolean => TERMINAL.has(s);

/** The Studio's Prepare note (src/lib/studio/prepare.ts PREPARE_NOTE — the golden pins the two equal): a run with it
 *  pauses after its prompt by design, so its card leaves when it pauses. */
export const STUDIO_PREPARE_NOTE = "Prepared in the Studio";

/** One step of a run's definition, in words (the server's — openRuns.ts compactDefinition). */
export type OpenStep = {
  key: string;
  /** "Who is who · Gemini 3.8 Flash" · "Wan 3.0" · "Measure the clip" (the step's own title + its model) */
  label: string;
  /** costs (llm · model · gpu); a free step (FR) is never named on the card */
  paid: boolean;
};
/** A run's definition as the card needs it (shared by a batch's children: keyed by the root run — the batch, else the
 *  run itself). */
export type OpenDef = {
  /** the workflow's name ("Video · Wan 3.0") */
  name: string;
  /** the workflow it opens (an id, or builtin:<slug>) */
  ref: string | null;
  /** it makes a video (the tile's shape and glyph) */
  video: boolean;
  /** the steps, in the definition's order */
  steps: OpenStep[];
};
/** One open run, as the route answers it. */
export type OpenRunView = {
  id: string;
  /** a batch child: its batch; null for a run of its own */
  parent: string | null;
  itemIndex: number | null;
  /** the run whose definition it runs (OpenAnswer.defs' key): the batch for a child, else itself */
  root: string;
  status: string;
  /** ISO */
  createdAt: string;
  /** the character the run is about (params.characterId, else its inputs' first) */
  characterId: string | null;
  /** a Studio Prepare (params.note) — see STUDIO_PREPARE_NOTE */
  prepare: boolean;
  /** the run's own input picture on our storage (the clip, the photo, the post's slide 1); null = none */
  still: string | null;
  /** step key → its status (only the steps that have left `pending`; a map step: running while any child runs) */
  states: Record<string, string>;
  /** a step linked a generations row (the hand-over is due) */
  linked: boolean;
  error: string | null;
};
/** GET /api/workflows/runs?open=1[&ids=…] → */
export type OpenAnswer = {
  runs: OpenRunView[];
  /** root run id → its definition in words */
  defs: Record<string, OpenDef>;
  /** asked ids that are not a card's run (a batch parent, a run about nobody, gone) — never asked again */
  skip: string[];
};

/** The page's state: the runs it knows (open, or ended since it knew them) and their definitions. */
export type QueuedState = { runs: Record<string, OpenRunView>; defs: Record<string, OpenDef> };
export const EMPTY_QUEUED: QueuedState = { runs: {}, defs: {} };
/** A run this page knew while it was open, now ended (the toast and the rows' refresh read these). */
export type EndedRun = { run: OpenRunView; def: OpenDef | null };
/** A run that draws a card, with its definition's words (feedItems feedItemsOf takes these). */
export type QueuedCard = { run: OpenRunView; def: OpenDef | null };

// ── keys ──
/** The card's key — and the React key of the run's first output once its row landed (feedItems). */
export const queuedKeyOf = (r: { id: string; itemIndex: number | null }): string =>
  `run:${r.id.toLowerCase()}${r.itemIndex !== null && r.itemIndex !== undefined ? `:${r.itemIndex}` : ""}`;
/** A row's run key (its params.workflow stamp), or null when no workflow made it. */
export function rowRunKeyOf(j: { params?: unknown }): string | null {
  const s = feedRunOf(j);
  return s ? queuedKeyOf({ id: s.runId, itemIndex: s.itemIndex }) : null;
}

// ── the merges ──
const STEP_RANK: Record<string, number> = { pending: 0, ready: 1, running: 2, done: 3, skipped: 3, failed: 3, cancelled: 3 };
const rankOf = (s: string): number => STEP_RANK[s] ?? 0;

/** A read's answer into the state: the database wins (a run's row replaces the known one), except that a run this page
 *  saw end never opens again (an answer read before the end, landing after it); step states never go back (a late
 *  answer under a Realtime step event). → the new state and the runs that ended with this answer. */
export function mergeAnswer(state: QueuedState, a: OpenAnswer): { state: QueuedState; ended: EndedRun[] } {
  const runs = { ...state.runs };
  const defs = { ...state.defs, ...a.defs };
  const ended: EndedRun[] = [];
  for (const r of a.runs) {
    const cur = runs[r.id];
    if (cur && isEndedRun(cur.status)) continue;
    const states: Record<string, string> = { ...r.states };
    if (cur) for (const [k, s] of Object.entries(cur.states)) if (rankOf(s) > rankOf(states[k] ?? "pending")) states[k] = s;
    const next: OpenRunView = { ...r, states, linked: r.linked || !!cur?.linked };
    runs[r.id] = next;
    if (cur && isOpenRun(cur.status) && isEndedRun(next.status)) ended.push({ run: next, def: defs[next.root] ?? null });
  }
  for (const id of a.skip) delete runs[id];
  return { state: { runs, defs }, ended };
}

/** A Realtime workflow_runs payload (the new row). → the new state, whether it ended a run this page knew, and the id to
 *  read when the run is not known yet (a new run: the route says whether it is a card's — and gives its words). */
export function applyRunRow(state: QueuedState, row: Obj): { state: QueuedState; ended: EndedRun | null; unknown: string | null } {
  const id = str(row.id).toLowerCase();
  const status = str(row.status);
  if (!id || !status) return { state, ended: null, unknown: null };
  const cur = state.runs[id];
  if (!cur) return { state, ended: null, unknown: isOpenRun(status) ? id : null };
  if (isEndedRun(cur.status) || cur.status === status) return { state, ended: null, unknown: null };
  const next: OpenRunView = { ...cur, status, ...(typeof row.error === "string" || row.error === null ? { error: (row.error as string | null) ?? null } : {}) };
  const s = { ...state, runs: { ...state.runs, [id]: next } };
  return { state: s, ended: isOpenRun(cur.status) && isEndedRun(status) ? { run: next, def: state.defs[next.root] ?? null } : null, unknown: null };
}

/** A Realtime workflow_steps payload: its status onto the run's step (a map child: the step runs while one does; a
 *  linked row noted). Unknown run → nothing (the run's own event, or the poll, reads it). */
export function applyStepRow(state: QueuedState, row: Obj): QueuedState {
  const runId = str(row.run_id).toLowerCase();
  const key = str(row.key);
  const status = str(row.status);
  const cur = runId ? state.runs[runId] : undefined;
  if (!cur || !key || !status || isEndedRun(cur.status)) return state;
  const child = row.map_index !== null && row.map_index !== undefined;
  const was = cur.states[key] ?? "pending";
  // a map child only ever says "running" for its step (the parent row says when the step is done)
  const want = child ? (status === "running" && rankOf(was) < rankOf("running") ? "running" : was) : rankOf(status) >= rankOf(was) || status === "pending" ? status : was;
  const linked = cur.linked || !!row.generation_id || (Array.isArray(row.generation_ids) && row.generation_ids.length > 0);
  if (want === was && linked === cur.linked) return state;
  return { ...state, runs: { ...state.runs, [runId]: { ...cur, states: { ...cur.states, [key]: want }, linked } } };
}

/** The ended runs beyond the newest `keep` forgotten (an ended run is kept a while: an answer read before its end that
 *  lands after it must not open it again — mergeAnswer). */
export const ENDED_KEEP = 200;
export function pruneEnded(state: QueuedState, keep = ENDED_KEEP): QueuedState {
  const ended = Object.values(state.runs).filter((r) => isEndedRun(r.status));
  if (ended.length <= keep) return state;
  const drop = new Set(ended.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(keep).map((r) => r.id));
  const runs: Record<string, OpenRunView> = {};
  for (const [id, r] of Object.entries(state.runs)) if (!drop.has(id)) runs[id] = r;
  return { ...state, runs };
}

/** the runs of the state still open (the poll asks for them by id: an end it missed comes back) */
export const openIdsOf = (state: QueuedState): string[] =>
  Object.values(state.runs)
    .filter((r) => isOpenRun(r.status))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((r) => r.id);

// ── what shows ──
/** The runs that draw a card (see the header): open, not a paused Studio Prepare, about a character, no row of theirs
 *  among the Feed's rows (`jobs` — every row it holds, not only the ones it draws: a run whose row is not a Feed row
 *  shows nothing, RB1's rule). Newest first. */
export function shownQueued(state: QueuedState, jobs: readonly Job[]): QueuedCard[] {
  const withRow = new Set<string>();
  for (const j of jobs) {
    const s = feedRunOf(j);
    if (s) withRow.add(s.runId);
  }
  return Object.values(state.runs)
    .filter((r) => isOpenRun(r.status) && !(r.status === "paused" && r.prepare) && !!r.characterId && !withRow.has(r.id.toLowerCase()))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.id < b.id ? -1 : 1))
    .map((run) => ({ run, def: state.defs[run.root] ?? null }));
}

/** child run → its batch, for every batch child the page knows (shown or not): a child's row joins its batch the moment
 *  it lands — before the Feed's runs read has named the row's run (feedItemsOf's `knownParents`). */
export function queuedParentsOf(state: QueuedState): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of Object.values(state.runs)) if (r.parent) m.set(r.id, r.parent);
  return m;
}

/** A run that shows, in the card's words. */
export type QueuedView = {
  /** the foot line ("Queued" · "Who is who · Gemini 3.8 Flash" · "Waiting for your review") */
  line: string;
  /** a review waits (no sweep; Open) */
  paused: boolean;
  /** History's run page (the batch item's own run resolves to its item there) */
  href: string;
};

/** The card's line (see the header). */
export function queuedLineOf(r: Pick<OpenRunView, "status" | "states">, def: OpenDef | null): string {
  if (r.status === "paused") return QUEUED_COPY.paused;
  if (r.status !== "running" || !def) return QUEUED_COPY.queued;
  const paid = def.steps.filter((s) => s.paid);
  const running = paid.find((s) => r.states[s.key] === "running");
  if (running) return running.label;
  const done = [...paid].reverse().find((s) => r.states[s.key] === "done");
  return done ? done.label : QUEUED_COPY.queued;
}

export function queuedViewOf(r: OpenRunView, def: OpenDef | null): QueuedView {
  return { line: queuedLineOf(r, def), paused: r.status === "paused", href: `/history/${r.id}` };
}

/** The failed step's words (the first that failed, in the definition's order — a free step too: a failure is never
 *  hidden); "" = not known (a run that failed outside its steps). */
export function failedLabelOf(r: Pick<OpenRunView, "states">, def: OpenDef | null): string {
  const s = def?.steps.find((x) => r.states[x.key] === "failed");
  return s?.label ?? "";
}

/** The toast for a run that ended (see the header): failed while its card showed (about a character, no row of it among
 *  the Feed's rows — `hasRow`) → `Run failed · {step}` · Open → History (a batch child: its batch's run page, and the
 *  batch is the toast's `key` — one per batch); anything else (done, cancelled, a run whose row is here) → null. */
export function failedToastOf(e: EndedRun, hasRow: boolean): { title: string; href: string; key: string } | null {
  if (e.run.status !== "failed" || hasRow || !e.run.characterId) return null;
  const label = failedLabelOf(e.run, e.def);
  const root = e.run.parent ?? e.run.id;
  return { title: label ? `${QUEUED_COPY.failed} · ${label}` : QUEUED_COPY.failed, href: `/history/${root}`, key: root };
}

/** A route answer, read defensively (a body from another build, a proxy's page): what is not the shape is dropped. */
export function readOpenAnswer(body: unknown): OpenAnswer {
  const b = isObj(body) ? body : {};
  const runs = (Array.isArray(b.runs) ? b.runs : []).filter(
    (r): r is OpenRunView => isObj(r) && typeof r.id === "string" && !!r.id && typeof r.status === "string" && typeof r.root === "string" && isObj(r.states),
  );
  const defs: Record<string, OpenDef> = {};
  if (isObj(b.defs))
    for (const [k, d] of Object.entries(b.defs)) if (isObj(d) && Array.isArray(d.steps) && typeof d.name === "string") defs[k] = d as unknown as OpenDef;
  const skip = (Array.isArray(b.skip) ? b.skip : []).filter((x): x is string => typeof x === "string");
  return { runs, defs, skip };
}
