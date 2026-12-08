"use client";

// History's data. Three sources, read under RLS (select-own) with the browser client, merged into one newest-first list
// of runs (historyModel.mergeRuns):
//   1. the workflow runs — workflow_runs' top-level rows (a batch's children read in one more select; their outputs are
//      the generations stamped params.workflow.runId = the run or a child, read in chunks of ids by
//      the plain run_id column — a trigger keeps it equal to that stamp, indexed (user_id, run_id); OP11);
//   2. the old bar rows — generations with no batch and no workflow stamp (a carousel's slides fold into one run, the
//      Studio's groupCarousels rule);
//   3. the old Bulk batches — history/batchAggs.fetchBatchList (their own rows), their aggregates (aggsOf) only once the
//      merged list reaches them (historyModel.holdUnreadBatches, OP11); a batch's own generations only when it is opened or
//      shown as a strip (`loadBatch`).
// Each source reads a page (PAGE.*); "Show older" doubles every page. The full read (all five sources) runs on the mount
// and on "Show older". Live (audit 12-07 PF-5, historyLive.ts): a generations Realtime row History already holds is laid
// over its copy (no read); any other row, a workflow_runs change and the 10 s poll while anything runs start a LIVE
// re-read after a short pause: the workflow runs + the bar rows only (the old batches too while one of them runs), and
// of the workflow runs only those still moving or changed since the last read have their children and outputs read
// again. The characters and the Trash ids stay as the full read left them. The character list (names + avatars) is
// the shared fetchCharacters cache.
// History keeps every row the owner moved to Trash; a run holding one wears "in Trash" (historyModel withTrashed /
// trashChipOf). The trashed ids are one small read through GET /api/saved/trash?ids=1.
// Who started a run (started_by; RUN_COLS_BY / BAR_COLS_BY): a database without the column answers 42703 and the read
// goes again without it (and stays without it for the page's life). HistoryPage shows it in the lightbox's last Info
// row in team mode only (team.ts whoRowOf).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { missingColumn } from "@/lib/team";
import { pageAll } from "@/lib/pageAll";
import { readInLanes } from "@/lib/parallel";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { aggsOf, fetchBatchList, withAgg, type Agg, type BatchRow } from "@/components/history/batchAggs";
import { patchRows, settledRunIds, type WfRaw } from "@/components/history/historyLive";
import { readTrashedIds } from "@/components/saved/useSaved";
import { groupCarousels } from "@/components/carousel/carouselJobs";
import { upscaleOf, upscaleUsdOf } from "@/lib/upscaleView";
import { isWanRow, rowUsd, wanAnalysisUsd, wanAtlasUsd } from "@/lib/useSpend";
import { RAW_SORT_SLUG } from "@/lib/rawSort/definition";
import {
  holdUnreadBatches,
  mergeRuns,
  reelIdOfClip,
  runFromBar,
  runFromBatch,
  runFromWorkflow,
  type BarGen,
  type BatchGenLite,
  type BatchLite,
  type CharacterIndex,
  type HistRun,
  type KidLite,
  type WfGenLite,
  type WfRunLite,
  withTrashed,
} from "@/components/history/historyModel";

type Supabase = ReturnType<typeof createClient>;
type Obj = Record<string, unknown>;

const PAGE = { runs: 60, bar: 120, batches: 40 };
const CHUNK = 120;
const POLL_MS = 10_000;

// `item_count` is a computed field (a batch's item count; null = a single run) — never select `items` itself: the whole
// array is ~96 % of the list's bytes and only its length is needed
const RUN_COLS =
  "id, status, workflow_id, workflow_slug, name:definition->>name, item_count, error, cost, characterId:inputs->>characterId, model:inputs->>model, characters:inputs->characters, clip:inputs->>clip, params, created_at, started_at";
/** + who started it — RUN_COLS itself stays the one literal the goldens read */
const RUN_COLS_BY = `${RUN_COLS}, started_by`;
// OC3: + a Clean outfit child's kept try (its tile shows that one — historyModel runFromWorkflow)
const KID_COLS = "id, parent_run_id, item_index, status, error, kept:outputs->clean->kept";
// + endpoint (the provider that served the row — the lightbox's "Provider"); OC3: + step (the step that made it)
const WF_GEN_COLS =
  "id, status, image_urls, error, created_at, endpoint, run_id, w:params->width, h:params->height, kind:params->run->>kind, ratio:params->run->inputs->>ratio, step:params->workflow->>key";
// prompt + character_id: Open in the Studio reads a swap row's prompt and her id; endpoint: the provider
const BAR_COLS = "id, status, mode, model, prompt, params, image_urls, error, created_at, character_id, endpoint";
/** + who started it (generations.started_by — a Studio carousel's slides, a Playground run carry it) */
const BAR_COLS_BY = `${BAR_COLS}, started_by`;
/** false once the database answered that started_by is not there (the page's life) */
let byCol = true;
const BATCH_GEN_COLS =
  "id, batch_id, status, image_urls, error, created_at, mode, w:params->width, h:params->height, swapOutputs:params->swapOutputs, swapBatch:params->swap->batch";

const chunks = <T,>(list: readonly T[], n = CHUNK): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
};
/** chunk reads at once (each is an index read of a few ms on the database: the wait is the round trip, ≈ 250-400 ms).
 *  OP11 (2026-12-08): one after the other, Show older's 4th press waited 12 × ≈ 330 ms for History's outputs. */
const CHUNK_LANES = 4;
const readChunks = <T, R>(parts: readonly T[][], read: (part: T[]) => PromiseLike<R[]>): Promise<R[]> => readInLanes(parts, CHUNK_LANES, read);
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the character a run is about: its characterId input, else the first person picked, else the run's params */
function runCharacterId(r: Obj): string | null {
  if (typeof r.characterId === "string" && r.characterId) return r.characterId;
  const list = r.characters;
  if (Array.isArray(list) && isObj(list[0]) && typeof list[0].characterId === "string") return list[0].characterId as string;
  const p = isObj(r.params) ? r.params : {};
  return typeof p.characterId === "string" ? p.characterId : null;
}

/** a bar row's money: what it cost on the key + the app (done rows only — runFromBar asks for those) */
const barMoney = (g: BarGen): number => {
  const row = { mode: g.mode, prompt: null, params: g.params, image_urls: g.image_urls };
  if (upscaleOf(row)) return upscaleUsdOf(row) ?? 0;
  if (isWanRow(row)) return wanAtlasUsd(row) + wanAnalysisUsd(row);
  return rowUsd(row);
};

/** reel id → its author's handle (trending_items is readable by every signed-in person); a failed read = no names */
async function readReelHandles(sb: Supabase, ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  // as one chunk after the other: the chunks before the first failed one name their reels, none after it does
  const got = await readChunks(chunks(want), async (part) => {
    const { data, error } = await sb.from("trending_items").select("id, author_handle").in("id", part);
    return [error ? null : ((data ?? []) as { id: string; author_handle: string | null }[])];
  });
  for (const rows of got) {
    if (!rows) return out;
    for (const t of rows) if (t.author_handle) out.set(t.id, t.author_handle);
  }
  return out;
}

/** the top-level runs (a page) + their children + their outputs; `prev` = the last read: a run settled since then keeps
 *  its children and outputs from it (historyLive.settledRunIds) */
export async function readWorkflowRuns(sb: Supabase, limit: number, prev: WfRaw | null = null): Promise<WfRaw> {
  // RS1 (2026-12-08): the Library's Raw sort runs (one reader call per new Raw picture — src/lib/rawSortServer.ts) are
  // not tries: left out of History (their cost still counts in Costs)
  const read = (cols: string) =>
    sb.from("workflow_runs").select(cols).is("parent_run_id", null).or(`workflow_slug.is.null,workflow_slug.neq.${RAW_SORT_SLUG}`).order("created_at", { ascending: false }).range(0, limit - 1);
  let { data, error } = await read(byCol ? RUN_COLS_BY : RUN_COLS);
  if (error && byCol && missingColumn(error, "started_by")) {
    byCol = false; // no started_by on this database — the runs without it
    ({ data, error } = await read(RUN_COLS));
  }
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Obj[];
  const runs: WfRunLite[] = rows.map((r) => ({
    id: String(r.id),
    status: String(r.status),
    workflow_id: (r.workflow_id as string | null) ?? null,
    workflow_slug: (r.workflow_slug as string | null) ?? null,
    name: (r.name as string | null) ?? null,
    itemCount: typeof r.item_count === "number" ? r.item_count : null,
    error: (r.error as string | null) ?? null,
    cost: isObj(r.cost) ? r.cost : null,
    characterId: runCharacterId(r),
    // BP9: a Blueprints try (its note) opens in Blueprints; the model its stamp names
    ...(isObj(r.params) && typeof r.params.note === "string" ? { note: r.params.note } : {}),
    ...(isObj(r.params) && typeof r.params.model === "string" ? { stampModel: r.params.model } : {}),
    created_at: String(r.created_at),
    started_at: (r.started_at as string | null) ?? null,
    ...(typeof r.started_by === "string" && r.started_by ? { startedBy: r.started_by } : {}),
  }));
  // the reels' handles are read alongside the children and outputs (nothing below needs them)
  const handlesP = readReelHandles(sb, rows.map((r) => reelIdOfClip(r.clip))).catch(() => new Map<string, string>());
  const settled = settledRunIds(prev, runs);
  const keptKids = (prev?.kids ?? []).filter((k) => settled.has(k.parent_run_id));
  const keptOwners = new Set([...settled, ...keptKids.map((k) => k.id)]);
  const batchIds = runs.filter((r) => r.itemCount !== null && !settled.has(r.id)).map((r) => r.id);
  const kids: KidLite[] = [
    ...keptKids,
    ...(await readChunks(chunks(batchIds, 60), (ids) =>
      pageAll<KidLite>((from, to) => sb.from("workflow_runs").select(KID_COLS).in("parent_run_id", ids).order("item_index", { ascending: true }).range(from, to).returns<KidLite[]>()),
    )),
  ];
  const owners = [...runs.filter((r) => r.itemCount === null).map((r) => r.id), ...kids.map((k) => k.id)].filter((id) => !keptOwners.has(id));
  const gens: WfGenLite[] = [
    ...(prev?.gens ?? []).filter((g) => keptOwners.has(g.run_id)),
    ...(await readChunks(chunks(owners), (ids) =>
      pageAll<WfGenLite>((from, to) =>
        sb.from("generations").select(WF_GEN_COLS).in("run_id", ids).is("archived_at", null).order("created_at", { ascending: true }).range(from, to).returns<WfGenLite[]>(),
      ),
    )),
  ];
  const handles = await handlesP;
  rows.forEach((r, i) => {
    const h = handles.get(reelIdOfClip(r.clip) ?? "");
    if (h) runs[i]!.reel = h;
  });
  return { runs, kids, gens, more: rows.length >= limit };
}

async function readBarRows(sb: Supabase, limit: number): Promise<{ rows: BarGen[]; more: boolean }> {
  // the rows a workflow made belong to their run; a Bulk batch's to the batch
  const base = () => sb.from("generations").select(byCol ? BAR_COLS_BY : BAR_COLS).is("archived_at", null).is("batch_id", null);
  let res = await base().is("params->workflow", null).order("created_at", { ascending: false }).range(0, limit - 1);
  if (res.error && byCol && missingColumn(res.error, "started_by")) {
    byCol = false; // no started_by on this database — the rows without it
    res = await base().is("params->workflow", null).order("created_at", { ascending: false }).range(0, limit - 1);
  }
  if (res.error) res = await base().order("created_at", { ascending: false }).range(0, limit - 1); // a PostgREST that refuses the JSON path
  if (res.error) throw new Error(res.error.message);
  const all = (res.data ?? []) as unknown as BarGen[];
  const rows = all.filter((g) => !(isObj(g.params) && isObj(g.params.workflow)));
  return { rows, more: all.length >= limit };
}

async function readBatchGens(sb: Supabase, ids: string[]): Promise<Record<string, BatchGenLite[]>> {
  const out: Record<string, BatchGenLite[]> = {};
  const got = await readChunks(chunks(ids, 30), (part) =>
    pageAll<BatchGenLite & { batch_id: string }>((from, to) =>
      sb.from("generations").select(BATCH_GEN_COLS).in("batch_id", part).order("created_at", { ascending: true }).range(from, to).returns<(BatchGenLite & { batch_id: string })[]>(),
    ),
  );
  for (const g of got) (out[g.batch_id] ??= []).push(g);
  return out;
}

/** the owner's rows in Trash (GET /api/saved/trash?ids=1 — the route asks, so the browser never asks for a column that
 *  may not be there) — on any failure: none */
async function readTrashed(): Promise<Set<string>> {
  try {
    return new Set((await readTrashedIds()).ids);
  } catch {
    return new Set();
  }
}

async function readCharacters(): Promise<CharacterIndex> {
  try {
    const list = await fetchCharacters();
    const byId = new Map<string, { name: string; avatar: string | null }>();
    const byName = new Map<string, { id: string; name: string; avatar: string | null }>();
    for (const c of list) {
      const ref = { name: c.name, avatar: characterAvatar(c) };
      byId.set(c.id, ref);
      byName.set(c.name.toLowerCase(), { id: c.id, ...ref });
    }
    return { byId, byName };
  } catch {
    return { byId: new Map(), byName: new Map() };
  }
}

type Raw = {
  wf: { runs: WfRunLite[]; kids: KidLite[]; gens: WfGenLite[]; more: boolean };
  bar: { rows: BarGen[]; more: boolean };
  /** the batches' own rows; their aggregates are read once the list reaches them (`aggs`, OP11) */
  batches: { list: BatchRow[]; more: boolean };
  chars: CharacterIndex;
  /** the owner's rows in Trash */
  trashed: Set<string>;
};

export type HistoryData = {
  runs: HistRun[] | null;
  error: string | null;
  /** more to read further back */
  more: boolean;
  loadingOlder: boolean;
  showOlder: () => void;
  /** read an old batch's own outputs (it opened, or Strips shows it) */
  loadBatches: (ids: string[]) => void;
};

export function useHistoryRuns(): HistoryData {
  const [raw, setRaw] = useState<Raw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [batchGens, setBatchGens] = useState<Record<string, BatchGenLite[]>>({});
  /** the aggregates read so far, by batch id (OP11: only of the batches the list has reached) */
  const [aggs, setAggs] = useState<Record<string, Agg>>({});
  const aggsRef = useRef(aggs);
  useEffect(() => {
    aggsRef.current = aggs;
  }, [aggs]);
  const askedAggs = useRef<Set<string>>(new Set());
  /** a failed aggregates read: the next good read asks again (bumps `aggTry`) */
  const aggFailed = useRef(false);
  const [aggTry, setAggTry] = useState(0);
  const busy = useRef(false);
  const again = useRef(false);
  /** the read running now, with every pass queued behind it: a load asked while it runs waits for it (OP11 — Show older's
   *  "Reading…" ended at once when a live read was in flight, before its own queued pass had landed) */
  const pass = useRef<Promise<void>>(Promise.resolve());
  const alive = useRef(true);
  const scaleRef = useRef(scale);
  const askedBatches = useRef<Set<string>>(new Set());

  // the last read (the live re-read keeps what it does not read again from it)
  const rawRef = useRef<Raw | null>(null);
  const keep = useCallback((next: Raw) => {
    rawRef.current = next;
    setRaw(next);
  }, []);
  /** an old Bulk batch is running (the live re-read then reads the batches too) */
  const batchLive = useRef(false);
  // what the queued read must be: one full read wins over any number of live ones
  const wantFull = useRef(false);
  // OP11 (2026-12-08): a full read that also reads every run's children and outputs again (the mount, a Realtime
  // (re)subscribe). Show older is a full read WITHOUT it: the runs already read and settled keep theirs (historyLive
  // settledRunIds, as the live re-read does), only the runs it adds are asked — 480 → 1,273 rows: 7 chunks, not 12
  const wantAll = useRef(false);
  // a Realtime row was patched while a read was in flight: that read's answer may predate it and replaces it, so the
  // next pass reads every run's outputs again (no settled run kept from the last read)
  const rereadRuns = useRef(false);

  const load = useCallback(async (mode: "full" | "older" | "live" = "full") => {
    if (mode !== "live") wantFull.current = true;
    if (mode === "full") wantAll.current = true;
    if (busy.current) {
      again.current = true;
      return pass.current;
    }
    busy.current = true;
    const run = async () => {
      try {
        do {
          again.current = false;
          const sb = createClient();
          const k = scaleRef.current;
          const prev = rawRef.current;
          const full = wantFull.current || !prev;
          const keepSettled = !!prev && !wantAll.current && !rereadRuns.current;
          wantFull.current = false;
          wantAll.current = false;
          rereadRuns.current = false;
          const [wf, bar, list, chars, trashed] = await Promise.all([
            readWorkflowRuns(sb, PAGE.runs * k, keepSettled ? prev.wf : null),
            readBarRows(sb, PAGE.bar * k),
            full || batchLive.current ? fetchBatchList(PAGE.batches * k) : Promise.resolve(null),
            full ? readCharacters() : Promise.resolve(prev.chars),
            full ? readTrashed() : Promise.resolve(prev.trashed),
          ]);
          if (!alive.current) return;
          const batches = list ? { list, more: list.length >= PAGE.batches * k } : prev!.batches;
          keep({ wf, bar, batches, chars, trashed });
          setError(null);
          if (aggFailed.current) {
            aggFailed.current = false;
            setAggTry((n) => n + 1);
          }
          // the batches already on the list keep their figures fresh (a full read, or one of them runs)
          const shown = list ? list.map((b) => b.id).filter((id) => id in aggsRef.current) : [];
          if (shown.length) {
            const got = await aggsOf(shown);
            if (alive.current) setAggs((prev) => ({ ...prev, ...Object.fromEntries(got) }));
          }
          // a batch already opened keeps its outputs fresh
          const open = [...askedBatches.current];
          if (open.length && (full || batchLive.current)) {
            const got = await readBatchGens(sb, open);
            if (alive.current) setBatchGens((prev) => ({ ...prev, ...got }));
          }
        } while (again.current && alive.current);
      } catch (e) {
        if (alive.current) setError(e instanceof Error ? e.message : String(e));
      } finally {
        busy.current = false;
      }
    };
    pass.current = run();
    return pass.current;
  }, [keep]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Realtime: a run of the user's moved, or a row History does not hold yet → a live re-read after a short pause
  // (batched); a row it holds → laid over its copy, no read (historyLive.patchRows)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load("live"), 1500);
  }, [load]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const onGeneration = useCallback(
    (row: Obj) => {
      const cur = rawRef.current;
      const next = cur ? patchRows(cur, row) : null;
      if (next) keep(next);
      // a read in flight answers what it read before this row moved: read again after it, every run's outputs included
      if (!next || busy.current) {
        if (busy.current) rereadRuns.current = true;
        soon();
      }
    },
    [keep, soon],
  );
  useUserRowsChannel<{ id: string }>("workflow_runs", "history-runs", () => soon(), async ({ cancelled }) => {
    if (!cancelled()) await load();
  });
  useUserRowsChannel<{ id: string }>("generations", "history-rows", (row) => onGeneration(row), () => {});

  const held = useMemo<{ runs: HistRun[]; want: string[] } | null>(() => {
    if (!raw) return null;
    const kidsOf = new Map<string, KidLite[]>();
    for (const k of raw.wf.kids) (kidsOf.get(k.parent_run_id) ?? kidsOf.set(k.parent_run_id, []).get(k.parent_run_id)!).push(k);
    const ownerOf = new Map<string, string>();
    for (const r of raw.wf.runs) ownerOf.set(r.id, r.id);
    for (const k of raw.wf.kids) ownerOf.set(k.id, k.parent_run_id);
    const gensOf = new Map<string, WfGenLite[]>();
    for (const g of raw.wf.gens) {
      const o = ownerOf.get(g.run_id);
      if (o) (gensOf.get(o) ?? gensOf.set(o, []).get(o)!).push(g);
    }
    const wfRuns = raw.wf.runs.map((r) => {
      const gens = gensOf.get(r.id) ?? [];
      return withTrashed(runFromWorkflow(r, kidsOf.get(r.id) ?? [], gens, raw.chars), gens.map((g) => g.id), raw.trashed);
    });
    const { list, groups } = groupCarousels(raw.bar.rows);
    const barRuns = list.map((g) => {
      const rows = groups.get(g.id)?.slides ?? [g];
      return withTrashed(runFromBar(rows, barMoney, raw.chars), rows.map((x) => x.id), raw.trashed);
    });
    const batchRuns = raw.batches.list.map((b) => runFromBatch(withAgg(b, aggs[b.id]) as unknown as BatchLite, batchGens[b.id] ?? null, raw.chars));
    const merged = mergeRuns([
      { runs: wfRuns, more: raw.wf.more },
      { runs: barRuns, more: raw.bar.more },
      { runs: batchRuns, more: raw.batches.more },
    ]).runs;
    return holdUnreadBatches(merged, new Set(Object.keys(aggs)));
  }, [raw, batchGens, aggs]);
  const runs = held?.runs ?? null;
  // the batches the list has reached and whose figures are not in yet: one read for all of them
  const wantKey = held?.want.join(",") ?? "";
  useEffect(() => {
    const want = wantKey ? wantKey.split(",").filter((id) => !askedAggs.current.has(id)) : [];
    if (!want.length) return;
    for (const id of want) askedAggs.current.add(id);
    void aggsOf(want)
      .then((got) => alive.current && setAggs((prev) => ({ ...prev, ...Object.fromEntries(got) })))
      .catch((e: unknown) => {
        for (const id of want) askedAggs.current.delete(id);
        aggFailed.current = true;
        if (alive.current) setError(e instanceof Error ? e.message : String(e));
      });
  }, [wantKey, aggTry]);
  const more = !!raw && (raw.wf.more || raw.bar.more || raw.batches.more);

  // a 10 s poll while anything runs (Realtime is the fast path; this is the net)
  const live = (runs ?? []).some((r) => r.live);
  useEffect(() => {
    batchLive.current = (runs ?? []).some((r) => r.live && r.source === "batch");
  }, [runs]);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState !== "hidden") void load("live");
    }, POLL_MS);
    return () => clearInterval(t);
  }, [live, load]);

  const showOlder = useCallback(() => {
    scaleRef.current *= 2;
    setScale(scaleRef.current);
    setLoadingOlder(true);
    void load("older").finally(() => alive.current && setLoadingOlder(false));
  }, [load]);

  const loadBatches = useCallback((ids: string[]) => {
    const want = ids.filter((id) => !askedBatches.current.has(id));
    if (!want.length) return;
    for (const id of want) askedBatches.current.add(id);
    void readBatchGens(createClient(), want)
      .then((got) => alive.current && setBatchGens((prev) => ({ ...prev, ...Object.fromEntries(want.map((id) => [id, got[id] ?? []])) })))
      .catch(() => {
        for (const id of want) askedBatches.current.delete(id);
      });
  }, []);

  void scale;
  return { runs, error, more, loadingOlder, showOlder, loadBatches };
}
