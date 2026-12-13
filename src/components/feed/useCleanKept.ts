"use client";

// OC3 (2026-12-08, Adam) · the « Kept » / « Not kept » tags of All generations (lib/outfitClean/keptTag.ts: the rule).
// The rows that are a Clean outfit's try (their stamp's step `first` / `retry`, their run's workflow_slug "outfit-clean"
// — the runs read useFeedRuns already holds) name their runs; those runs' three facts are ONE batched read of
// workflow_runs under RLS (≤ 100 ids a read): status, outputs->clean->kept, outputs->>image. A run that has ended (done,
// failed, cancelled) is kept for the page's life; a run still going is read again every POLL_MS while the page shows
// one of its rows (its verdict lands with no new generations row). No run of « Clean outfit » on the page → no read.
// SP-W5 15 (2026-12-13): the Feed's runs read (useFeedRuns) carries status + outputs->clean->kept for every run it reads;
// an ENDED run whose `kept` names its try is laid here (noteCleanFacts) — its tag needs no read of its own. A run still
// going, or one without a usable `kept` (done before OC2: its tag reads outputs->>image), is read and polled as before.

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { feedRunOf } from "@/components/feed/jobsView";
import type { FeedRuns } from "@/components/feed/feedItems";
import { createClient } from "@/lib/supabase/client";
import type { Job } from "@/lib/jobs";
import { cleanTryStepOf, isCleanRunSlug, keptStepOf, keptTagsOf, type CleanRunFacts, type CleanTryRow, type KeptTag } from "@/lib/outfitClean/keptTag";

const READ_MAX = 100;
const POLL_MS = 15_000;
const ENDED = new Set(["done", "failed", "cancelled"]);
/** the projection the tag reads (keptTag.ts CleanRunFacts) */
export const CLEAN_RUN_COLS = "id, status, kept:outputs->clean->kept, image:outputs->>image";

const known = new Map<string, CleanRunFacts>();
const EMPTY: ReadonlyMap<string, CleanRunFacts> = new Map();
let snapshot: ReadonlyMap<string, CleanRunFacts> = EMPTY;
const listeners = new Set<() => void>();
const listen = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

async function readCleanRuns(ids: readonly string[]): Promise<void> {
  try {
    for (let i = 0; i < ids.length; i += READ_MAX) {
      const { data } = await createClient().from("workflow_runs").select(CLEAN_RUN_COLS).in("id", ids.slice(i, i + READ_MAX));
      for (const r of (data ?? []) as unknown as { id: string; status: string; kept?: unknown; image?: unknown }[]) {
        known.set(r.id.toLowerCase(), { status: String(r.status), kept: r.kept ?? null, image: typeof r.image === "string" ? r.image : null });
      }
    }
  } catch {
    // a failed read: no tag until the next one
  }
  snapshot = new Map(known);
  listeners.forEach((l) => l());
}

/** SP-W5 15: runs another read already holds (the Feed's runs read: id, status, kept) — each ENDED run whose `kept`
 *  names a try is laid here as if this store had read it; the rest (going, failed without a pick, pre-OC2) are left to
 *  this store's own read. Never throws. */
export function noteCleanFacts(rows: readonly { id?: unknown; status?: unknown; kept?: unknown }[], stepOf: (f: CleanRunFacts) => unknown = keptStepOf): void {
  let n = 0;
  for (const r of rows) {
    // a run still going is never laid (its poll stays), whatever the step reader says — `stepOf` is keptStepOf; the
    // golden (feed-ui sp15b) passes one that takes anything, so this check is pinned on its own
    if (typeof r.id !== "string" || typeof r.status !== "string" || !ENDED.has(r.status) || r.kept === null || r.kept === undefined) continue;
    const facts: CleanRunFacts = { status: r.status, kept: r.kept };
    if (!stepOf(facts)) continue;
    known.set(r.id.toLowerCase(), facts);
    n++;
  }
  if (!n) return;
  snapshot = new Map(known);
  listeners.forEach((l) => l());
}

/** scripts/feed-ui-golden.mts (sp15) only: what the store holds, and empty it; never used by the app */
export const cleanKeptTest = {
  facts: (): ReadonlyMap<string, CleanRunFacts> => new Map(known),
  reset(): void {
    known.clear();
    snapshot = EMPTY;
  },
};

/** The try rows on the page: a finished row of a « Clean outfit » run's `first` / `retry` step. Pure. */
export function cleanTryRowsOf(jobs: readonly Job[], runs: FeedRuns): CleanTryRow[] {
  const out: CleanTryRow[] = [];
  for (const j of jobs) {
    if (!j.dbId) continue;
    const step = cleanTryStepOf(j.params);
    if (!step) continue;
    const stamp = feedRunOf(j);
    if (!stamp || !isCleanRunSlug(runs.get(stamp.runId)?.slug)) continue;
    out.push({ id: j.dbId, runId: stamp.runId, step, status: j.status, urls: j.images ?? null });
  }
  return out;
}

/** row id → its tag (see the header) */
export function useCleanKept(jobs: readonly Job[], runs: FeedRuns): ReadonlyMap<string, KeptTag> {
  const facts = useSyncExternalStore(listen, () => snapshot, () => EMPTY);
  const rows = useMemo(() => cleanTryRowsOf(jobs, runs), [jobs, runs]);
  // the runs not ended yet (never read, or still going at the last read)
  const open = [...new Set(rows.map((r) => r.runId))].filter((id) => !ENDED.has(facts.get(id)?.status ?? "")).sort().join(",");
  useEffect(() => {
    if (!open) return;
    const ids = open.split(",");
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      await readCleanRuns(ids);
      if (!stop) timer = setTimeout(tick, POLL_MS);
    };
    // a run never read → now; one read and still going → after the pause
    timer = setTimeout(tick, ids.some((id) => !known.has(id)) ? 0 : POLL_MS);
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [open]);
  return useMemo(() => keptTagsOf(rows, facts), [rows, facts]);
}
