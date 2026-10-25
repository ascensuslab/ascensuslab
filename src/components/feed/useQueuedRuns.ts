"use client";

// The Feed's open runs, live (slice FQ1, 2026-10-25 — the model and the rules: ./queuedRuns.ts). The feed's own
// pattern (useJobsFeed): one Realtime channel per table on the user's own rows (useUserRowsChannel), the mount's read
// right after the channel joined, a slow poll as the safety net.
//   - the hydrate: GET /api/workflows/runs?open=1 once the workflow_runs channel joined (the server answers the runs in
//     words — openRuns.ts; the browser never reads a definition).
//   - Realtime workflow_runs: a known run's status lands at once (applyRunRow — an end is reported to `onEnded`); a run
//     the page does not know (a new run, a batch's children) is read by id — the route says whether a card stands for it
//     (`skip`: never asked again). Realtime workflow_steps: the step's status onto its run (applyStepRow — the line).
//   - the reads: one at a time; what is asked meanwhile is asked together after it (300 ms after the first ask).
//   - the poll: every FALLBACK_MS (12 s) while a run the page knows is open (and the tab is shown): open=1 + those runs
//     by id — a missed event (an end, a step) comes back; and on the window's focus.
// The state is a ref + a version (the reports to `onEnded` happen outside React's updaters, once each).

import { useCallback, useEffect, useRef, useState } from "react";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { FALLBACK_MS } from "@/lib/jobs";
import {
  EMPTY_QUEUED,
  OPEN_IDS_MAX,
  applyRunRow,
  applyStepRow,
  mergeAnswer,
  openIdsOf,
  pruneEnded,
  readOpenAnswer,
  type EndedRun,
  type OpenAnswer,
  type QueuedState,
} from "@/components/feed/queuedRuns";

type Row = Record<string, unknown> & { id: string };
const READ_TIMEOUT_MS = 15_000;
const SOON_MS = 300;

async function readOpen(open: boolean, ids: readonly string[]): Promise<OpenAnswer | null> {
  const sp = new URLSearchParams();
  if (open) sp.set("open", "1");
  if (ids.length) sp.set("ids", ids.slice(0, OPEN_IDS_MAX).join(","));
  try {
    const res = await fetch(`/api/workflows/runs?${sp}`, { cache: "no-store", signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
    if (!res.ok) return null;
    return readOpenAnswer(await res.json());
  } catch {
    return null; // offline / a platform page / the wait ran out: the next ask or the poll reads again
  }
}

/** The page's open runs (see the header). `onEnded`: a run the page knew while open has ended (done · failed ·
 *  cancelled) — called once per run. */
export function useQueuedRuns(onEnded?: (e: EndedRun) => void): QueuedState {
  const ref = useRef<QueuedState>(EMPTY_QUEUED);
  const [state, setState] = useState<QueuedState>(EMPTY_QUEUED);
  const endedRef = useRef(onEnded);
  useEffect(() => {
    endedRef.current = onEnded;
  });
  const commit = useCallback((next: QueuedState, ended: readonly EndedRun[]) => {
    if (next !== ref.current) {
      ref.current = next;
      setState(next);
    }
    for (const e of ended) endedRef.current?.(e);
  }, []);

  // the reads: what is wanted, what is in flight, what is not a card's run
  const want = useRef<{ open: boolean; ids: Set<string> }>({ open: false, ids: new Set() });
  const busy = useRef(false);
  const skip = useRef<Set<string>>(new Set());
  const asking = useRef<Set<string>>(new Set());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, []);

  const pump = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (alive.current) {
        const w = want.current;
        const ids = [...w.ids].filter((id) => !skip.current.has(id));
        if (!w.open && !ids.length) break;
        const now = ids.slice(0, OPEN_IDS_MAX);
        want.current = { open: false, ids: new Set(ids.slice(OPEN_IDS_MAX)) };
        now.forEach((id) => asking.current.add(id));
        const a = await readOpen(w.open, now);
        now.forEach((id) => asking.current.delete(id));
        if (!a || !alive.current) continue;
        a.skip.forEach((id) => skip.current.add(id));
        const r = mergeAnswer(ref.current, a);
        commit(pruneEnded(r.state), r.ended);
      }
    } finally {
      busy.current = false;
    }
  }, [commit]);

  const ask = useCallback(
    (q: { open?: boolean; ids?: readonly string[] }, delay = SOON_MS) => {
      if (q.open) want.current.open = true;
      for (const id of q.ids ?? []) if (!skip.current.has(id) && !asking.current.has(id)) want.current.ids.add(id);
      // nothing to read; a read in flight takes what was added on its next turn (pump loops while anything is wanted)
      if ((!want.current.open && !want.current.ids.size) || busy.current || timer.current) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        void pump();
      }, delay);
    },
    [pump],
  );

  useUserRowsChannel<Row>(
    "workflow_runs",
    "feed-runs",
    (row) => {
      const r = applyRunRow(ref.current, row);
      commit(r.state, r.ended ? [r.ended] : []);
      if (r.unknown) ask({ ids: [r.unknown] });
    },
    ({ cancelled }) => {
      if (!cancelled()) ask({ open: true }, 0);
    },
  );
  useUserRowsChannel<Row>(
    "workflow_steps",
    "feed-run-steps",
    (row) => {
      // a step of a run the page has not read (its run's own event came before the channel joined): read the run
      const runId = typeof row.run_id === "string" ? row.run_id.toLowerCase() : "";
      if (runId && !ref.current.runs[runId]) {
        if (row.status === "running") ask({ ids: [runId] });
        return;
      }
      commit(applyStepRow(ref.current, row), []);
    },
    () => {},
  );

  // the poll (see the header) and the focus read
  const anyOpen = openIdsOf(state).length > 0;
  useEffect(() => {
    if (!anyOpen) return;
    const t = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      ask({ open: true, ids: openIdsOf(ref.current) }, 0);
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, [anyOpen, ask]);
  useEffect(() => {
    const onFocus = () => ask({ open: true, ids: openIdsOf(ref.current) }, 0);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [ask]);

  return state;
}
