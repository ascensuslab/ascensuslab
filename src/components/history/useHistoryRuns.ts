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
// and on "Show older": sources 1-3 and the Trash ids as ONE same-origin request (GET /api/history/read, OP11 12-08 — the
// readers are lib/history/read.ts, shared with the route; historyRoute.ts), the characters beside it; an answer that is
// not a clean 200 of the right shape → the browser makes the same reads itself, once. Show older aborts a route read of a
// smaller page; the unmount aborts too (an abort never falls back). Live (audit 12-07 PF-5, historyLive.ts): a generations Realtime row History already holds is laid
// over its copy (no read); any other row, a workflow_runs change (HB1: but one that moves nothing History reads —
// historyLive.runEventMovesNothing) and the 10 s poll while anything runs start a LIVE re-read after a short pause: the workflow runs + the bar rows only (the old batches too while one of them runs), and
// of the workflow runs only those still moving or changed since the last read have their children and outputs read
// again. The characters and the Trash ids stay as the full read left them. The character list (names + avatars) is
// the shared fetchCharacters cache.
// History keeps every row the owner moved to Trash; a run holding one wears "in Trash" (historyModel withTrashed /
// trashChipOf). The trashed ids are one small read through GET /api/saved/trash?ids=1.
// Who started a run (started_by; RUN_COLS_BY / BAR_COLS_BY): a database without the column answers 42703 and the read
// goes again without it (and stays without it for the page's life). HistoryPage shows it in the lightbox's last Info
// row in team mode only (team.ts whoRowOf).
// HK1 (2026-12-13, historyKept.ts): the list as it stood when History was last left in this tab (page scale 1) paints at
// once, for the same keeper, under 10 min, taken once; the full read starts at mount then (as for the boot's read) and
// replaces it. A failed read or none in 10 s takes it down. Leaving at page scale 1 keeps the state for the next visit.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUserRowsChannel, type RowEvent } from "@/lib/useUserRowsChannel";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { HISTORY_K_MAX, readBatchGens, readHistoryPage, type HistoryRead } from "@/lib/history/read";
import { readHistoryFirst, readHistoryRoute } from "@/components/history/historyRoute";
import { hasHistoryEarly } from "@/lib/early/historyEarly";
import { useKeeper } from "@/components/studio/play/keep/useKept";
import { KEPT_FRESH_WAIT_MS, keeperOk } from "@/lib/keptList";
import { HISTORY_KEPT_READ, historyKept, keptOfRaw, rawOfKept } from "@/components/history/historyKept";
import { passQueue, type PassQueue } from "@/components/history/passQueue";
import { aggsOf, withAgg, type Agg } from "@/components/history/batchAggs";
import { patchRows, runEventMovesNothing, type RunImages } from "@/components/history/historyLive";
import { readTrashedIds } from "@/components/saved/useSaved";
import { groupCarousels } from "@/components/carousel/carouselJobs";
import { upscaleOf, upscaleUsdOf } from "@/lib/upscaleView";
import { isWanRow, rowUsd, wanAnalysisUsd, wanAtlasUsd } from "@/lib/useSpend";
import {
  holdUnreadBatches,
  mergeRuns,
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
  withTrashed,
} from "@/components/history/historyModel";

type Obj = Record<string, unknown>;

const POLL_MS = 10_000;

/** a bar row's money: what it cost on the key + the app (done rows only — runFromBar asks for those) */
export const barMoney = (g: BarGen): number => {
  const row = { mode: g.mode, prompt: null, params: g.params, image_urls: g.image_urls };
  if (upscaleOf(row)) return upscaleUsdOf(row) ?? 0;
  if (isWanRow(row)) return wanAtlasUsd(row) + wanAnalysisUsd(row);
  return rowUsd(row);
};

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

/** HistoryRead (wf, bar, batches — the batches' own rows; their aggregates are read once the list reaches them, `aggs`,
 *  OP11) + the characters and the Trash ids */
type Raw = HistoryRead & {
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
  const alive = useRef(true);
  /** the route read in flight (its page scale): Show older and the unmount abort it */
  const route = useRef<{ ctl: AbortController; k: number } | null>(null);
  const scaleRef = useRef(scale);
  /** the page scale of the rows History holds (a failed Show older puts scaleRef back to it) */
  const keptScale = useRef(0);
  const askedBatches = useRef<Set<string>>(new Set());
  // HK1: a kept list is on screen (no read pass has answered yet); the time of the last pass that answered (what is kept
  // on leaving is as old as it); the 10 s wait for the fresh answer
  const painted = useRef(false);
  const passAt = useRef(0);
  const lateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // the last read (the live re-read keeps what it does not read again from it)
  const rawRef = useRef<Raw | null>(null);
  const keep = useCallback((next: Raw) => {
    rawRef.current = next;
    setRaw(next);
  }, []);
  /** HK1: take a kept list down (its fresh read failed, or is not in after KEPT_FRESH_WAIT_MS): the page shows what it
   *  shows with nothing read — the skeleton, then the error or the late answer */
  const unpaint = useCallback(() => {
    if (!painted.current) return;
    painted.current = false;
    if (lateTimer.current) clearTimeout(lateTimer.current);
    rawRef.current = null;
    setRaw(null);
    setAggs({});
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

  // one read pass (the queue below runs them one at a time): what it reads is what the flags ask for since the last pass
  const runPass = useCallback(async () => {
    const sb = createClient();
    const k = scaleRef.current;
    // HK1: a kept list on screen is not a read: the pass reads everything, as a first one (the boot's read included)
    const prev = painted.current ? null : rawRef.current;
    const full = wantFull.current || !prev;
    const all = wantAll.current;
    const reread = rereadRuns.current;
    const keepSettled = !!prev && !all && !reread;
    wantFull.current = false;
    wantAll.current = false;
    rereadRuns.current = false;
    const charsP = full ? readCharacters() : Promise.resolve(prev.chars);
    // a full read (the mount, a (re)subscribe, Show older): one same-origin request (GET /api/history/read, the
    // Trash ids folded in); any answer but a clean one → the browser reads itself below, once
    let got: { page: Omit<Raw, "chars" | "trashed">; trashed: Set<string> } | null = null;
    if (full && k <= HISTORY_K_MAX) {
      const ctl = new AbortController();
      route.current = { ctl, k };
      // the page's first read takes the document's early read when there is one (lib/early/historyEarly.ts)
      const r = !prev && k === 1 ? await readHistoryFirst(ctl.signal) : await readHistoryRoute(k, true, ctl.signal);
      route.current = null;
      if ("aborted" in r) {
        // Show older asked a larger page, or the page left: this answer is not wanted and nothing falls back —
        // the queued pass reads (with what this pass was asked to read)
        wantFull.current = true;
        if (all) wantAll.current = true;
        if (reread) rereadRuns.current = true;
        void charsP.catch(() => {});
        return;
      }
      if ("ok" in r) got = { page: r.ok, trashed: new Set(r.ok.trashed ?? []) };
    }
    if (!got) {
      const [page, trashed] = await Promise.all([
        readHistoryPage(sb, k, keepSettled ? prev.wf : null, full || batchLive.current),
        full ? readTrashed() : Promise.resolve(prev!.trashed),
      ]);
      got = { page: { ...page, batches: page.batches ?? prev!.batches }, trashed };
    }
    const chars = await charsP;
    if (!alive.current) return;
    const { wf, bar, batches } = got.page;
    const list = full || batchLive.current ? batches.list : null;
    keep({ wf, bar, batches, chars, trashed: got.trashed });
    keptScale.current = k;
    passAt.current = Date.now();
    // HK1: the fresh answer replaced a kept list
    painted.current = false;
    if (lateTimer.current) clearTimeout(lateTimer.current);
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
  }, [keep]);
  /** the read queue (passQueue.ts), made on the first load */
  const queueRef = useRef<PassQueue | null>(null);
  const queueOf = useCallback(
    () =>
      (queueRef.current ??= passQueue(
        () => runPass(),
        (e) => {
          if (!alive.current) return;
          unpaint(); // HK1: a kept list never stands for a read that failed
          setError(e instanceof Error ? e.message : String(e));
        },
        () => alive.current,
      )),
    [runPass, unpaint],
  );
  const reading = () => queueRef.current?.busy() ?? false;

  /** ask for a read pass ("full": the mount, a (re)subscribe; "older": Show older; "live": a Realtime change, the poll):
   *  resolves when the pass that serves it ended — true, or false when it failed (never rejects; passQueue.ts) */
  const load = useCallback(
    (mode: "full" | "older" | "live" = "full"): Promise<boolean> => {
      if (mode !== "live") wantFull.current = true;
      if (mode === "full") wantAll.current = true;
      // a route read of a smaller page than Show older now wants is useless: stop it (no fallback); a (re)subscribe or a
      // live re-read waits behind the read in flight instead — a flapping channel queues ONE pass, never a restart loop
      const queue = queueOf();
      if (queue.busy() && route.current && route.current.k !== scaleRef.current) route.current.ctl.abort();
      return queue.ask();
    },
    [queueOf],
  );

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      route.current?.ctl.abort();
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
      if (!next || reading()) {
        if (reading()) rereadRuns.current = true;
        soon();
      }
    },
    [keep, soon],
  );
  // the document's early read is waiting (lib/early/historyEarly.ts): the first pass takes it at mount — it needs neither
  // the user (the channel's /auth/v1/user, which ended 0.2-0.5 s after the answer on www) nor the channel. The channel's
  // own pass is then a LIVE re-read (the runs and the bar rows; of the runs only those still moving), so what moved
  // between the snapshot and the subscribe is read again; a later (re)subscribe is a full read, as always
  const earlyFirst = useRef(false);
  useEffect(() => {
    if (!hasHistoryEarly()) return;
    earlyFirst.current = true;
    void load();
  }, [load]);
  // HK1: the list kept when History was last left (historyKept.ts), taken once for this keeper (a keeper of "me" waits
  // for the real one) and painted one task later unless a pass has answered by then; its full read starts now, as for
  // the boot's read (the channel's own pass is then a live re-read)
  const who = useKeeper();
  const tookKept = useRef(false);
  useEffect(() => {
    if (tookKept.current || !keeperOk(who)) return;
    tookKept.current = true;
    const kept = historyKept.take(who, HISTORY_KEPT_READ);
    if (!kept) return;
    setTimeout(() => {
      if (!alive.current || rawRef.current) return;
      painted.current = true;
      const r = rawOfKept(kept);
      rawRef.current = r;
      setRaw(r);
      setAggs((prev) => ({ ...kept.aggs, ...prev }));
      lateTimer.current = setTimeout(() => {
        if (!painted.current || !alive.current) return;
        unpaint();
        setError(`History did not answer in ${KEPT_FRESH_WAIT_MS / 1000} s.`);
      }, KEPT_FRESH_WAIT_MS);
      if (!earlyFirst.current && !reading()) {
        earlyFirst.current = true;
        void load();
      }
    }, 0);
  }, [who, load, unpaint]);
  // HK1: leaving History keeps its list for the next visit in this tab — at page scale 1, a read's answer (never a kept
  // list nobody read again), for the keeper of this render; a cleanup that runs because the keeper changed keeps nothing,
  // and neither does one after a sign-out (the store's epoch moved)
  const whoNow = useRef(who);
  useLayoutEffect(() => {
    whoNow.current = who;
  });
  useEffect(() => {
    const since = historyKept.epoch();
    return () => {
      if (whoNow.current !== who) return;
      const r = rawRef.current;
      if (!r || painted.current || keptScale.current !== 1 || !passAt.current) return;
      historyKept.keep(who, HISTORY_KEPT_READ, keptOfRaw(r, aggsRef.current), { since, at: passAt.current });
    };
  }, [who]);
  useEffect(() => () => {
    if (lateTimer.current) clearTimeout(lateTimer.current);
  }, []);
  // HB1 (historyLive.runEventMovesNothing): a run event that moves nothing History reads (the worker's heartbeat, a
  // lease) starts no re-read. `images` = each row's last event; a (re)join or an error of the channel forgets them, since
  // events may have been missed while it was away
  const runImages = useRef<RunImages>(new Map());
  const onRunEvent = useCallback(
    (row: Obj, ev: RowEvent) => {
      if (!runEventMovesNothing(rawRef.current, { eventType: ev.eventType, new: row, errors: ev.errors }, runImages.current)) soon();
    },
    [soon],
  );
  const forgetRunImages = useCallback(() => runImages.current.clear(), []);
  useUserRowsChannel<{ id: string }>("workflow_runs", "history-runs", onRunEvent, async ({ cancelled }) => {
    const mode = earlyFirst.current ? "live" : "full";
    earlyFirst.current = false;
    if (!cancelled()) await load(mode);
  }, forgetRunImages);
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
    const k = (scaleRef.current *= 2);
    setScale(k);
    setLoadingOlder(true);
    void load("older").then((ok) => {
      // only the latest press ends "Reading…" (an earlier press's pass may end first); a failed one puts the scale back
      // to what History holds, so the next press reads the next page, not two at once
      if (!alive.current || scaleRef.current !== k) return;
      if (!ok && keptScale.current < k) {
        scaleRef.current = Math.max(1, keptScale.current);
        setScale(scaleRef.current);
      }
      setLoadingOlder(false);
    });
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
