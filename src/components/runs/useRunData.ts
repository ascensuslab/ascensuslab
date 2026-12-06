// The run view's data (slice U3, 2026-10-07). A RunView (GET /api/workflows/runs/[id]) carries neither the definition
// snapshot (a step's `when`, its `with.model`), nor a batch's items (what each item has of its own), nor the children's
// steps — so the view reads the rows themselves, under RLS (select-own; phase-ao): the run, its children, every step
// of them — three narrow selects — and builds the model with runModel.buildModel. The API's getRun is the run's
// NUDGE (a live run gets ≤ 10 s of advancing on the server) and the 404: it is called on mount and every 5 s while the
// run is live (sequential, never two at once). Realtime: workflow_runs + workflow_steps are in the publication — any
// change on this run, its children or their steps re-reads (debounced). A model name a step's title does not carry is
// looked up once through the routes' node shapes (`getNodeShapes({ model })`, cached 10 min) — never an id on screen.
// Also here: the summaries' extras for the Runs list, the "Runs ▾" popover and History › Runs (one select by ids),
// the dock's in-flight count, and (RAW, slice S4a, 2026-10-07) `useStepInputs` — what a script step was GIVEN, read on
// demand for one run: the API's StepView carries no `inputs` and the view's narrow select leaves them out (a script's
// `code` rides in them; an item's detail or a selected node asks for its own steps only).
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { WF_KEYS, WorkflowsApiError, getNodeShapes, getRun, listRuns } from "@/lib/workflows/client";
import { invalidate } from "@/lib/clientCache";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import type { ProviderId } from "@/lib/providers";
import {
  asSummaries,
  buildModel,
  modelIdsToName,
  runIsLive,
  type KidRowLite,
  type Obj,
  type RunModel,
  type RunRowLite,
  type RunSummary,
  type StepRowLite,
} from "@/components/runs/runModel";

const RUN_COLS =
  "id, workflow_id, workflow_slug, definition, inputs, items, concurrency, status, outputs, error, cost, params, stop_after, created_at, started_at, finished_at";
const KID_COLS = "id, item_index, inputs, status, error, cost, outputs, started_at, finished_at";
const STEP_COLS = "run_id, key, kind, map_index, status, attempt, outputs, generation_id, generation_ids, usd, error, started_at, finished_at";
const PAGE = 1000;
const POLL_MS = 5_000;

type Supabase = ReturnType<typeof createClient>;

/** every step of these runs (paged past PostgREST's 1,000-row clamp) */
async function readSteps(sb: Supabase, runIds: string[]): Promise<StepRowLite[]> {
  const out: StepRowLite[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from("workflow_steps").select(STEP_COLS).in("run_id", runIds).order("created_at", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as unknown as StepRowLite[]));
    if (!data || data.length < PAGE) return out;
  }
}

const names: Record<string, string> = {};
/** PV1: model id → who serves it (the shaped node's model.provider) */
const providers: Record<string, ProviderId> = {};
const asking = new Map<string, Promise<void>>();
/** model id → its own name, once looked up (the Runs list's chips read it too) */
export const knownNames = (): Readonly<Record<string, string>> => ({ ...names });
/** model id → its own name (the routes' node shapes; the kind that takes it, no problems) — PV1: and its provider */
export function lookUpName(id: string): Promise<void> {
  if (names[id] || asking.has(id)) return asking.get(id) ?? Promise.resolve();
  const p = getNodeShapes({ model: id })
    .then((a) => {
      const hit = (a.nodes ?? []).find((n) => n.model?.name && !n.problems?.length);
      if (hit?.model?.name) names[id] = hit.model.name;
      if (hit?.model?.provider) providers[id] = hit.model.provider;
    })
    .catch(() => {});
  asking.set(id, p);
  return p;
}

export type RunData = {
  model: RunModel | null;
  /** model id → name (grows as lookups land) */
  names: Readonly<Record<string, string>>;
  /** PV1: model id → who serves it (grows as lookups land) */
  providers: Readonly<Record<string, ProviderId>>;
  loading: boolean;
  notFound: boolean;
  error: string | null;
  /** a 1 s clock while the run is live (the running cells' time) */
  now: number;
  reload: () => void;
};

export function useRunData(id: string): RunData {
  const [model, setModel] = useState<RunModel | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameTick, setNameTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const runIds = useRef<Set<string>>(new Set([id]));
  const busy = useRef(false);
  const again = useRef(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        const sb = createClient();
        const { data: run, error: e1 } = await sb.from("workflow_runs").select(RUN_COLS).eq("id", id).maybeSingle();
        if (e1) throw new Error(e1.message);
        if (!run) {
          if (alive.current) setNotFound(true);
          return;
        }
        const r = run as unknown as RunRowLite;
        let kids: KidRowLite[] = [];
        if (Array.isArray(r.items)) {
          const { data, error: e2 } = await sb.from("workflow_runs").select(KID_COLS).eq("parent_run_id", id).order("item_index", { ascending: true });
          if (e2) throw new Error(e2.message);
          kids = (data ?? []) as unknown as KidRowLite[];
        }
        const ids = Array.isArray(r.items) ? kids.map((k) => k.id) : [id];
        runIds.current = new Set([id, ...ids]);
        const steps = ids.length ? await readSteps(sb, ids) : [];
        const m = buildModel(r, kids, steps);
        if (!alive.current) return;
        setModel(m);
        setError(null);
        // the model names a title does not carry (looked up once; the cells redraw when they land)
        const want = modelIdsToName(m.def, m.items.flatMap((i) => i.steps)).filter((x) => !names[x]);
        if (want.length) void Promise.all(want.map(lookUpName)).then(() => alive.current && setNameTick((n) => n + 1));
      } while (again.current && alive.current);
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
    }
  }, [id]);

  // Realtime: this run, its children, their steps → re-read (debounced)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 400);
  }, [load]);
  useUserRowsChannel<{ id: string; parent_run_id?: string | null }>(
    "workflow_runs",
    `run-view-${id}`,
    (row) => {
      if (row.id === id || row.parent_run_id === id || runIds.current.has(row.id)) soon();
    },
    async ({ cancelled }) => {
      if (!cancelled()) await load();
    },
  );
  useUserRowsChannel<{ id: string; run_id?: string }>(
    "workflow_steps",
    `run-view-steps-${id}`,
    (row) => {
      if (row.run_id && runIds.current.has(row.run_id)) soon();
    },
    () => {},
  );

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  // the nudge: once on mount (also the 404), then every 5 s while the run is live — one at a time
  const live = model ? runIsLive(model) : true;
  useEffect(() => {
    let stop = false;
    let t: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      try {
        invalidate(WF_KEYS.run(id));
        const v = await getRun(id);
        if (stop) return;
        if (v && typeof v === "object") await load();
      } catch (e) {
        if (stop) return;
        if (e instanceof WorkflowsApiError && e.status === 404) setNotFound(true);
      }
      if (!stop && live) t = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stop = true;
      if (t) clearTimeout(t);
    };
  }, [id, live, load]);

  // the running cells' clock
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [live]);

  void nameTick;
  return { model, names: { ...names }, providers: { ...providers }, loading: !model && !notFound && !error, notFound, error, now, reload: () => void load() };
}

// ── the summaries' extras (the Runs list, the popover, History › Runs) ──────────────────────────────────────
export type RunExtras = {
  defInputs: WorkflowDefinition["inputs"];
  defSteps: WorkflowDefinition["steps"];
  characters: unknown;
  characterId: string | null;
};
/** a few definition bits + the run's character pick, for a page of summaries (one select by ids) */
export async function fetchRunExtras(ids: string[]): Promise<Record<string, RunExtras>> {
  if (!ids.length) return {};
  const { data } = await createClient()
    .from("workflow_runs")
    .select("id, def_inputs:definition->inputs, def_steps:definition->steps, characters:inputs->characters, character_id:inputs->>characterId")
    .in("id", ids);
  const out: Record<string, RunExtras> = {};
  for (const r of (data ?? []) as unknown as Obj[]) {
    out[String(r.id)] = {
      defInputs: Array.isArray(r.def_inputs) ? (r.def_inputs as WorkflowDefinition["inputs"]) : [],
      defSteps: Array.isArray(r.def_steps) ? (r.def_steps as WorkflowDefinition["steps"]) : [],
      characters: r.characters,
      characterId: typeof r.character_id === "string" ? r.character_id : null,
    };
  }
  return out;
}

/** a run's first results (History › Runs thumbs): the rows its steps made, newest run first; a batch's from its
 *  first children (the stamp carries the CHILD's id) */
export async function fetchRunThumbs(runs: { id: string; batch: boolean }[], perRun = 5): Promise<Record<string, string[]>> {
  if (!runs.length) return {};
  const sb = createClient();
  const owner = new Map<string, string>();
  for (const r of runs) if (!r.batch) owner.set(r.id, r.id);
  const batchIds = runs.filter((r) => r.batch).map((r) => r.id);
  if (batchIds.length) {
    const { data } = await sb.from("workflow_runs").select("id, parent_run_id").in("parent_run_id", batchIds).lt("item_index", perRun);
    for (const k of (data ?? []) as { id: string; parent_run_id: string }[]) owner.set(k.id, k.parent_run_id);
  }
  if (!owner.size) return {};
  const { data: gens } = await sb
    .from("generations")
    .select("id, image_urls, status, created_at, run_id:params->workflow->>runId")
    .in("params->workflow->>runId", [...owner.keys()])
    .eq("status", "completed")
    .order("created_at", { ascending: true })
    .limit(500);
  const out: Record<string, string[]> = {};
  for (const g of (gens ?? []) as unknown as { image_urls: string[] | null; run_id: string }[]) {
    const run = owner.get(g.run_id);
    const u = g.image_urls?.[0];
    if (!run || !u) continue;
    const list = (out[run] ??= []);
    if (list.length < perRun) list.push(u);
  }
  return out;
}

/** the latest runs as summaries (the API), typed */
export async function latestRuns(opts: { status?: string; limit?: number } = {}): Promise<RunSummary[]> {
  const a = await listRuns(opts);
  return asSummaries(a.runs);
}

/** the dock: how many runs are in flight + the latest run (a click opens it); 20 s while live, 60 s when idle */
export function useRunsInFlight(): { inFlight: number; latestId: string | null } {
  const [state, setState] = useState<{ inFlight: number; latestId: string | null }>({ inFlight: 0, latestId: null });
  useEffect(() => {
    let on = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const read = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      let inFlight = 0;
      try {
        const live = await latestRuns({ status: "running,queued", limit: 100 });
        inFlight = live.length;
        const latestId = live[0]?.id ?? (await latestRuns({ limit: 1 }))[0]?.id ?? null;
        if (on) setState({ inFlight, latestId });
      } catch {
        // the tables may not exist yet on a fresh database — the dock just shows no badge
      }
      if (on) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void read(), inFlight > 0 ? 20_000 : 60_000);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void read();
    };
    document.addEventListener("visibilitychange", onVisible);
    void read();
    return () => {
      on = false;
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearTimeout(timer);
    };
  }, []);
  return state;
}

// ── what a step was given (RAW, slice S4a) ────────────────────────────────────────────────────────────────────────
type InputsOut = Record<string, Obj | null>;
const inputsCache = new Map<string, InputsOut>();
/** the resolved fields of some steps of ONE run (its top-level rows, map children left out), `code` / `ports` dropped —
 *  read under RLS when asked; `stamp` (the steps' statuses) re-reads it when a step moves. {} until it lands. */
export function useStepInputs(runId: string | null, keys: readonly string[], stamp = ""): InputsOut {
  const want = keys.slice().sort().join(",");
  const cacheKey = runId && want ? `${runId}|${want}|${stamp}` : "";
  const [got, setGot] = useState<{ key: string; v: InputsOut } | null>(null);
  useEffect(() => {
    if (!cacheKey || inputsCache.has(cacheKey)) return;
    let on = true;
    void (async () => {
      try {
        const { data, error } = await createClient()
          .from("workflow_steps")
          .select("key, map_index, inputs")
          .eq("run_id", runId!)
          .in("key", want.split(","))
          .is("map_index", null);
        if (error) throw new Error(error.message);
        const v: InputsOut = {};
        for (const r of (data ?? []) as unknown as { key: string; inputs: Obj | null }[]) {
          if (!r.inputs || typeof r.inputs !== "object") {
            v[r.key] = null;
            continue;
          }
          const rest: Obj = {};
          for (const [k, x] of Object.entries(r.inputs)) if (k !== "code" && k !== "ports") rest[k] = x;
          v[r.key] = rest;
        }
        inputsCache.set(cacheKey, v);
        if (on) setGot({ key: cacheKey, v });
      } catch {
        // the inputs are a convenience: the outputs still show
      }
    })();
    return () => {
      on = false;
    };
  }, [cacheKey, runId, want]);
  if (!cacheKey) return {};
  return inputsCache.get(cacheKey) ?? (got && got.key === cacheKey ? got.v : {});
}
