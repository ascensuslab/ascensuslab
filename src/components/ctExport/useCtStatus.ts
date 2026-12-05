"use client";

// CT2a — the gate and the states on screen.
//   useCtGate()           the one GET /api/ct-export/models per page load: `connected` false (403 / any failure) →
//                         the caller renders NOTHING of the feature
//   useCtStatus(targets)  labId → the CT's state for the outputs on screen (POST /api/ct-export/status, ≤ 200 a call);
//                         read again after any send on the page; polled every 4 s (2 min at most) while one is moving
//   watchSent(...)        the send's own watch: the poll that says "In the Content Tracker" / "couldn't copy" (+ Retry)

import { useEffect, useMemo, useRef, useState } from "react";
import type { CtStatusItemResult, CtTarget } from "@/lib/ctExport/model";
import { CT_POLL_MAX, CT_POLL_MS, CT_UI_COPY, isMoving, labIdOfSend, settledToastsOf, uniqueTargets } from "@/lib/ctExport/ui";
import { emitCtStates, onCtSent, onCtStates, postStatus, readCtGate, type CtGate } from "@/components/ctExport/api";
import { toast } from "@/components/ui/feedback";

/** Is this account on the agency's Content Tracker? (`ready` false while the one read runs: render nothing then too) */
export function useCtGate(): CtGate {
  const [g, setG] = useState<CtGate>({ ready: false, connected: false, models: [] });
  useEffect(() => {
    let on = true;
    void readCtGate().then((x) => on && setG(x));
    return () => {
      on = false;
    };
  }, []);
  return g;
}

export type CtStates = ReadonlyMap<string, CtStatusItemResult>;
const NONE: CtStates = new Map();

/** labId → the CT's state of these outputs (absent = never sent / not known). Nothing is read off the gate. */
export function useCtStatus(targets: readonly CtTarget[]): CtStates {
  const gate = useCtGate();
  const list = useMemo(() => uniqueTargets(targets.filter((t) => !t.item_id && t.media_index >= 0)), [targets]);
  const key = useMemo(() => list.map(labIdOfSend).sort().join(","), [list]);
  const listRef = useRef(list);
  useEffect(() => {
    listRef.current = list;
  }, [list]);
  const [states, setStates] = useState<{ key: string; map: CtStates }>({ key: "", map: NONE });
  const [tick, setTick] = useState(0);
  const polls = useRef(0);

  // read on a new set, on every send on the page (tick), and while one moves (the poll below bumps tick)
  useEffect(() => {
    if (!gate.connected || !key) return;
    let on = true;
    void postStatus(listRef.current).then((got) => {
      if (!on) return;
      setStates((s) => {
        const map = new Map(s.key === key ? s.map : NONE);
        for (const r of got) map.set(r.labId, r);
        return { key, map };
      });
    });
    return () => {
      on = false;
    };
  }, [gate.connected, key, tick]);

  // a send anywhere: read again, the poll's budget anew; a state known anywhere: merged at once
  useEffect(() => {
    const offSent = onCtSent(() => {
      polls.current = 0;
      setTick((t) => t + 1);
    });
    const offStates = onCtStates((got) =>
      setStates((s) => {
        const mine = new Set(s.key.split(","));
        const hit = got.filter((r) => mine.has(r.labId));
        if (!hit.length) return s;
        const map = new Map(s.map);
        for (const r of hit) map.set(r.labId, { ...map.get(r.labId), ...r });
        return { key: s.key, map };
      }),
    );
    return () => {
      offSent();
      offStates();
    };
  }, []);

  const map = states.key === key ? states.map : NONE;
  const moving = useMemo(() => [...map.values()].some(isMoving), [map]);
  useEffect(() => {
    if (!moving || polls.current >= CT_POLL_MAX) return;
    const t = setTimeout(() => {
      polls.current++;
      setTick((x) => x + 1);
    }, CT_POLL_MS);
    return () => clearTimeout(t);
  }, [moving, map]);
  return gate.connected ? map : NONE;
}

// ── the send's watch (one per page): the files just sent, polled until each is done or failed (2 min at most), then said ──
type Watched = { target: CtTarget; retry: (t: CtTarget[]) => void };
const watched = new Map<string, Watched>();
let timer: ReturnType<typeof setTimeout> | null = null;
let rounds = 0;

async function pollWatched() {
  timer = null;
  const now = [...watched.values()];
  if (!now.length) return;
  const got = await postStatus(now.map((w) => w.target));
  emitCtStates(got);
  const settled = got.filter((r) => watched.has(r.labId) && (r.state === "done" || r.state === "failed"));
  const retryOf = new Map(settled.map((r) => [r.labId, watched.get(r.labId)!]));
  for (const r of settled) watched.delete(r.labId);
  const t = settledToastsOf(settled);
  if (t.done) toast(t.done);
  if (t.failed) {
    const again = t.failed.labIds.map((id) => retryOf.get(id)!).filter(Boolean);
    const retry = again[0]?.retry;
    toast({ ...t.failed, ...(retry ? { action: { label: CT_UI_COPY.retry, run: () => retry(again.map((w) => w.target)) } } : {}) });
  }
  if (++rounds >= CT_POLL_MAX) {
    watched.clear();
    return;
  }
  if (watched.size) timer = setTimeout(() => void pollWatched(), CT_POLL_MS);
}

/** the send's queued files: watched until they settle (`retry` = the send again, for the failed toast's Retry) */
export function watchSent(targets: readonly CtTarget[], retry: (t: CtTarget[]) => void) {
  if (!targets.length) return;
  for (const t of targets) watched.set(labIdOfSend(t), { target: t, retry });
  rounds = 0;
  if (!timer) timer = setTimeout(() => void pollWatched(), CT_POLL_MS);
}
