"use client";

// The Feed (2026-10-07, slice U5 — design/handoff-workflows-2026-10-07/CHANGES.md "Feed `/` (was Studio)"; Daniel, the
// same evening: "you don't really do much in the Studio; in the end you're just chatting with the agent" — the app is for
// watching, judging, reusing and the occasional manual run). Lives at /feed while the Studio stays at / (Fable's call:
// Daniel retires the bar only after he confirms the new surfaces; the flip / → Feed is one redirect later).
// The Studio's gallery without the bar: FeedHeader (title, counts, Clear failed, "Run…", the character dropdown, the
// spend chip), VideoGallery in its Feed mode (the whole body; a workflow run's rows as ONE joined group with its badge),
// the Lightbox in its Feed mode (RailRun, "Run again" / "Run with…" → the Run sheet), the toasts. The data is the
// Studio's store as built (useStudioState → useJobsFeed: the snapshot, Realtime, the backfills, Clear failed, the
// retries) — no bar is mounted, so nothing here generates; every manual run goes through the Run sheet (slice U2,
// mounted once by the shell — the Feed only calls useRunSheet().open).
// useRunParents: a batch's rows carry their CHILD run's id (params.workflow.runId + itemIndex); the batch is the
// child's workflow_runs.parent_run_id — read once per child (RLS select-own; ≤ 100 ids a read), kept for the page's
// life and in sessionStorage (a child's batch never changes), so a batch paints as one group from the snapshot on.
// The library ("Run…", "Run with…") is read once after the first paint (docs/INSTANT.md rule 7).

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { StudioCtx, useStudioState } from "@/components/studio/useStudioState";
import FeedHeader from "@/components/feed/FeedHeader";
import VideoGallery from "@/components/studio/VideoGallery";
import Lightbox from "@/components/studio/Lightbox";
import { batchChildRunIds, type RunParents } from "@/components/studio/studioJobs";
import { createClient } from "@/lib/supabase/client";
import { getLibrary } from "@/lib/workflows/client";
import type { Job } from "@/lib/jobs";

// ── a batch child's run → its batch (see the header) ──
const PARENTS_KEY = "rs.feed.runparents";
const PARENTS_KEEP = 500;
const PARENTS_READ_MAX = 100;
const parents = new Map<string, string>();
/** children already asked about (answered or not — a child the read did not return stays its own run) */
const asked = new Set<string>();
const EMPTY: RunParents = new Map();
/** what the components see: a new map on every change (the gallery and the lightbox regroup) */
let snapshot: RunParents = EMPTY;
let seeded = false;
const listeners = new Set<() => void>();
const changed = () => {
  snapshot = new Map(parents);
  listeners.forEach((l) => l());
};
const listen = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
function seed(): void {
  if (seeded) return;
  seeded = true;
  try {
    const raw = JSON.parse(sessionStorage.getItem(PARENTS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return;
    for (const pair of raw) {
      if (Array.isArray(pair) && typeof pair[0] === "string" && typeof pair[1] === "string") {
        parents.set(pair[0], pair[1]);
        asked.add(pair[0]);
      }
    }
    if (parents.size) changed();
  } catch {
    // storage refused or unparseable: the reads fill it
  }
}
function keep(): void {
  try {
    sessionStorage.setItem(PARENTS_KEY, JSON.stringify([...parents].slice(-PARENTS_KEEP)));
  } catch {
    // storage refused: kept for the page's life only
  }
}
async function readParents(ids: string[]): Promise<void> {
  ids.forEach((id) => asked.add(id));
  try {
    for (let i = 0; i < ids.length; i += PARENTS_READ_MAX) {
      const { data } = await createClient()
        .from("workflow_runs")
        .select("id, parent_run_id")
        .in("id", ids.slice(i, i + PARENTS_READ_MAX));
      for (const r of (data ?? []) as { id: string; parent_run_id: string | null }[]) {
        if (r.parent_run_id) parents.set(r.id.toLowerCase(), r.parent_run_id.toLowerCase());
      }
    }
  } catch {
    // a failed read: the rows stay their own runs until the next page
  }
  keep();
  changed();
}

/** child run id → its batch's run id, for the batch children among `jobs` (see the header). */
export function useRunParents(jobs: readonly Job[]): RunParents {
  const current = useSyncExternalStore(listen, () => snapshot, () => EMPTY);
  useEffect(() => seed(), []);
  const want = batchChildRunIds(jobs, parents)
    .filter((id) => !asked.has(id))
    .sort()
    .join(",");
  useEffect(() => {
    if (want) void readParents(want.split(","));
  }, [want]);
  return current;
}

export default function FeedNext() {
  const store = useStudioState();
  const runParents = useRunParents(store.jobs);
  const feed = useMemo(() => ({ parents: runParents }), [runParents]);
  // the library ("Run…", "Run with…"), once the page has painted
  useEffect(() => {
    const t = setTimeout(() => void getLibrary().catch(() => {}), 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <StudioCtx.Provider value={store}>
      <div className="fd-root" data-testid="feed">
        <FeedHeader />
        <VideoGallery feed={feed} />
        <Lightbox feed={feed} />
      </div>
    </StudioCtx.Provider>
  );
}
