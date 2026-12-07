"use client";

// CT2a — the gate and the states on screen.
//   useCtGate()           GET /api/ct-export/gate (OP5b: env + session, no CRM call): `connected` false → the caller renders NOTHING of the feature. CT7:
//                         only an answer is kept for the page (connected, or 403 not_connected); a failure is read again
//                         when the tab comes back
//   useCtStatus(targets)  labId → the CT's state for the outputs on screen (POST /api/ct-export/status, ≤ 200 a call);
//                         read again after any send on the page; polled while one is moving (ui.ts ctPollDelayOf: 4 s for
//                         2 min, then 20 s for 20 min, and once when the tab comes back). CT7: the map outlives a change
//                         of the tiles (only the files not known yet, or still moving, are read) and a failed read wipes
//                         nothing; a state answered with none drops the entry (a removed file loses its mark)
//   watchSent(...)        the send's own watch: the poll that says "In the Content Tracker" / "couldn't copy" (+ Retry);
//                         CT10: a replace's files (`replace`) say "Native Export applied" / "Couldn't apply" (+ Retry)
//   CT10: a done card whose Native Export re-export is on the worker (nativePending queued / running) is polled like a
//   moving one (its state, and so its mark, stay `done`)

import { useEffect, useMemo, useRef, useState } from "react";
import type { CtStatusItemResult, CtTarget } from "@/lib/ctExport/model";
import { CT_UI_COPY, ctPollDelayOf, ctReplacing, isMoving, mergeCtState, labIdOfSend, replaceOutcomeOf, settledToastsOf, uniqueTargets } from "@/lib/ctExport/ui";
import { emitCtStates, onCtSent, onCtStates, postStatus, readCtGate, type CtGate } from "@/components/ctExport/api";
import { toast } from "@/components/ui/feedback";

/** run `fn` when the tab comes back (focus, or visible again) */
function onBack(fn: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const vis = () => document.visibilityState === "visible" && fn();
  window.addEventListener("focus", fn);
  document.addEventListener("visibilitychange", vis);
  return () => {
    window.removeEventListener("focus", fn);
    document.removeEventListener("visibilitychange", vis);
  };
}

/** Is this account on the agency's Content Tracker? (`ready` false while the read runs: render nothing then too) */
export function useCtGate(): CtGate {
  const [g, setG] = useState<CtGate>({ ready: false, connected: false, models: [] });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let on = true;
    void readCtGate().then((x) => on && setG(x));
    return () => {
      on = false;
    };
  }, [again]);
  // CT7: a read that failed (not an answer) is tried again when the tab comes back
  const retry = g.ready && !g.connected && !g.final;
  useEffect(() => (retry ? onBack(() => setAgain((n) => n + 1)) : undefined), [retry]);
  return g;
}

export type CtStates = ReadonlyMap<string, CtStatusItemResult>;
const NONE: CtStates = new Map();

/** OP5b (CT-2): `got` merged into `m` (mergeCtState per file; `only` = which files this map takes) — the SAME map when
 *  nothing changed, so the marked tiles do not re-render on every poll answer. Pure. */
export function mergedCtStates(m: CtStates, got: readonly CtStatusItemResult[], only?: (labId: string, m: CtStates) => boolean): CtStates {
  let next: Map<string, CtStatusItemResult> | null = null;
  for (const r of got) {
    if (only && !only(r.labId, m)) continue;
    const old = (next ?? m).get(r.labId);
    const merged = mergeCtState(old, r);
    if (old && JSON.stringify(old) === JSON.stringify(merged)) continue;
    next ??= new Map(m);
    next.set(r.labId, merged);
  }
  return next ?? m;
}

/** labId → the CT's state of these outputs (absent = never sent / not known). Nothing is read off the gate. */
export function useCtStatus(targets: readonly CtTarget[]): CtStates {
  const gate = useCtGate();
  const list = useMemo(() => uniqueTargets(targets.filter((t) => !t.item_id && t.media_index >= 0)), [targets]);
  const key = useMemo(() => list.map(labIdOfSend).sort().join(","), [list]);
  const listRef = useRef(list);
  const [map, setMap] = useState<CtStates>(NONE);
  const mapRef = useRef(map);
  useEffect(() => {
    listRef.current = list;
    mapRef.current = map;
  }, [list, map]);
  const [sent, setSent] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** OP5b (CT-2): states merged into the map — the SAME map when nothing changed (mergedCtStates) */
  const mergeRef = useRef((got: readonly CtStatusItemResult[], only?: (labId: string, m: CtStates) => boolean) => setMap((m) => mergedCtStates(m, got, only)));

  /** read these and merge what came back (a failed batch brings nothing back: nothing is wiped) */
  const readRef = useRef((ts: readonly CtTarget[]) => {
    if (!ts.length) return;
    void postStatus(ts).then((got) => {
      if (!alive.current || !got.length) return;
      mergeRef.current(got);
    });
  });

  // a new set of tiles: only the files not known yet (or still moving) are read — the marks already known stay
  useEffect(() => {
    if (!gate.connected || !key) return;
    readRef.current(listRef.current.filter((t) => {
      const s = mapRef.current.get(labIdOfSend(t));
      return !s || isMoving(s) || ctReplacing(s);
    }));
  }, [gate.connected, key]);
  // a send anywhere on the page: every file on screen read again
  useEffect(() => {
    if (!gate.connected || !sent) return;
    readRef.current(listRef.current);
  }, [gate.connected, sent]);

  // a send anywhere: read again; a state known anywhere (a send's answers, the page's one poll): merged at once
  useEffect(() => {
    const offSent = onCtSent(() => setSent((t) => t + 1));
    const offStates = onCtStates((got) => {
      const mine = new Set(listRef.current.map(labIdOfSend));
      mergeRef.current(got, (labId, m) => mine.has(labId) || m.has(labId));
    });
    return () => {
      offSent();
      offStates();
    };
  }, []);

  // OP5b (CT-2): no poll of its own — the files on screen still moving are handed to the page's one poller (the send's
  // watch, quietly: no toast), whose answers come back on the bus above
  const movingKey = useMemo(
    () => list.filter((t) => isMoving(map.get(labIdOfSend(t))) || ctReplacing(map.get(labIdOfSend(t)))).map(labIdOfSend).sort().join(","),
    [list, map],
  );
  useEffect(() => {
    if (!gate.connected || !movingKey) return;
    const ids = new Set(movingKey.split(","));
    const hand = (now?: boolean) => watchQuiet(listRef.current.filter((t) => ids.has(labIdOfSend(t))), { now });
    hand();
    // the watch stops after its budget (≈ 22 min): while files on screen are still moving, a tab return hands them over
    // again and polls once at once (files the watch still holds are skipped, so a live watch is not polled twice)
    return onBack(() => hand(true));
  }, [gate.connected, movingKey]);
  return gate.connected ? map : NONE;
}

// ── the send's watch (one per page): the files just sent, polled until each is done or failed (4 s for 2 min, then 20 s
// for 20 min, and once when the tab comes back — ui.ts ctPollDelayOf), then said. OP5b (CT-2): the page's ONLY poller —
// useCtStatus hands it the files on screen still moving (`quiet`: polled, never toasted); nothing is polled while the tab
// is hidden (the next poll runs when it comes back) ──
type Watched = { target: CtTarget; retry?: (t: CtTarget[]) => void; replace?: boolean; quiet?: boolean };
const watched = new Map<string, Watched>();
let timer: ReturnType<typeof setTimeout> | null = null;
let rounds = 0;
let backOff: (() => void) | null = null;

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  const wait = watched.size ? ctPollDelayOf(rounds) : null;
  if (wait === null) {
    watched.clear();
    backOff?.();
    backOff = null;
    return;
  }
  // OP5b: a hidden tab polls nothing — the poll waits for the tab to come back (onBack below)
  if (typeof document === "undefined" || document.visibilityState !== "hidden") timer = setTimeout(() => void pollWatched(), wait);
  backOff ??= onBack(() => {
    if (!watched.size) return;
    if (timer) clearTimeout(timer);
    timer = null;
    void pollWatched();
  });
}

async function pollWatched() {
  timer = null;
  const now = [...watched.values()];
  if (!now.length) return schedule();
  const got = await postStatus(now.map((w) => w.target));
  emitCtStates(got);
  // CT10: a replace settles on its own verdict (the card stays `done` through it)
  // OP5b: a quiet file (handed over by useCtStatus) leaves the watch when it settles, with no toast
  for (const r of got) if (watched.get(r.labId)?.quiet && !isMoving(r) && !ctReplacing(r)) watched.delete(r.labId);
  const replaced = got.filter((r) => watched.get(r.labId)?.replace && replaceOutcomeOf(r, rounds) !== "wait");
  if (replaced.length) {
    const ok = replaced.filter((r) => replaceOutcomeOf(r, rounds) === "ok");
    const bad = replaced.filter((r) => replaceOutcomeOf(r, rounds) === "failed").map((r) => watched.get(r.labId)!);
    for (const r of replaced) watched.delete(r.labId);
    if (ok.length) toast({ kind: "ok", title: CT_UI_COPY.applied });
    if (bad.length) {
      const retry = bad[0].retry;
      toast({ kind: "err", title: CT_UI_COPY.applyFailed, ...(retry ? { action: { label: CT_UI_COPY.retry, run: () => retry(bad.map((w) => w.target)) } } : {}) });
    }
  }
  const settled = got.filter((r) => watched.has(r.labId) && !watched.get(r.labId)!.replace && !watched.get(r.labId)!.quiet && (r.state === "done" || r.state === "failed"));
  const retryOf = new Map(settled.map((r) => [r.labId, watched.get(r.labId)!]));
  for (const r of settled) watched.delete(r.labId);
  const t = settledToastsOf(settled);
  if (t.done) toast(t.done);
  if (t.failed) {
    const again = t.failed.labIds.map((id) => retryOf.get(id)!).filter(Boolean);
    const retry = again[0]?.retry;
    toast({ ...t.failed, ...(retry ? { action: { label: CT_UI_COPY.retry, run: () => retry(again.map((w) => w.target)) } } : {}) });
  }
  rounds++;
  if (!timer) schedule();
}

/** OP5b (CT-2): files on screen still moving (sent elsewhere, or before this page): polled by the one watch, quietly — a
 *  file already watched keeps its own entry (a send's toast is never dropped) */
export function watchQuiet(targets: readonly CtTarget[], o: { now?: boolean } = {}) {
  let added = false;
  for (const t of targets) {
    const id = labIdOfSend(t);
    if (watched.has(id)) continue;
    if (!watched.size && !timer) rounds = 0;
    watched.set(id, { target: t, quiet: true });
    added = true;
  }
  if (!added) return;
  if (o.now) {
    if (timer) clearTimeout(timer);
    timer = null;
    void pollWatched();
  } else if (!timer) schedule();
}

/** test seam (ct:golden w6): the watch's budget spent, as after ≈ 22 minutes */
export function spendCtWatchForTest() {
  rounds = Number.MAX_SAFE_INTEGER;
  schedule();
}

/** the send's queued files: watched until they settle (`retry` = the send again, for the failed toast's Retry). CT10:
 *  `replace` — the files of a replace send, settled by replaceOutcomeOf */
export function watchSent(targets: readonly CtTarget[], retry: (t: CtTarget[]) => void, o: { replace?: boolean } = {}) {
  if (!targets.length) return;
  for (const t of targets) watched.set(labIdOfSend(t), { target: t, retry, ...(o.replace ? { replace: true } : {}) });
  rounds = 0;
  if (!timer) schedule();
}
