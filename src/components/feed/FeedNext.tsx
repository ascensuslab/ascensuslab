"use client";

// The Feed (Hairline, slice U1, 2026-10-12 — Hairline README §1 "Feed", §2 "Lightbox", "Interactions", "State"; round 7
// CHANGES §1 "Feed props"). Purpose: see everything produced, newest first; open any output.
// The data layer: useFeedJobs (useJobsFeed — the snapshot, Realtime, the backfills — and the characters; until U8 the
// Studio's store; nothing here generates) + the runs read below. On top:
//   - FeedGrid: a full-bleed scroller under the glass strip (fixed, inset 0, padding 50 2 24 — the 48 px strip + 2 px;
//     its bar hidden, [data-flush]); the grid's rows / squares and size persist ("rs.feed.shape" / "rs.feed.size").
//   - the view tools in the strip (useStripTools — the shell's slot): shape · − · + · | · Filter.
//   - FeedFilter (Show Everything / By run / By day · Character · Status); a click outside and Esc close it.
//   - the Hairline Lightbox over everything, walking the finished outputs in the page's order and filters.
//   - the ambient: the newest finished output's still (useAmbient — the shell's default reads the same).
// Gone (D9; README "removes manual mode"): the Stone FeedHeader, the "Run…" menu (a manual run starts from Workflows ›
// Run or the Agent), the old gallery and lightbox (retired with the Studio in U8). "Clear failed" has no place in the
// Hairline Feed (not drawn).
// The runs read (was useRunParents, 2026-10-07): every workflow run the rows name (params.workflow.runId) is read once —
// workflow_runs (RLS select-own; ≤ 100 ids a read): its batch (parent_run_id), its workflow's id / slug and name (the
// run's definition) — then the batches the children named; kept for the page's life and in sessionStorage (a run's
// batch and definition never change), so a batch paints as one group and its name from the snapshot on.

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useFeedJobs } from "@/components/feed/useFeedJobs";
import { feedRunOf } from "@/components/feed/jobsView";
import FeedGrid from "@/components/feed/FeedGrid";
import FeedFilter, { FeedFilterSheet, FeedTools, phoneToggle } from "@/components/feed/FeedFilter";
import Lightbox from "@/components/lightbox/Lightbox";
import {
  DEFAULT_SIZE,
  ambientOf,
  feedItemsOf,
  filterCharactersOf,
  filterItems,
  lightboxItemsOf,
  sectionsOf,
  type FeedOrder,
  type FeedRunInfo,
  type FeedRuns,
  type FeedShape,
  type FeedStatus,
} from "@/components/feed/feedItems";
import { useStripTools } from "@/components/shell/Strip";
import { useAmbient } from "@/components/shell/Ambient";
import { createClient } from "@/lib/supabase/client";
import { thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import type { Job } from "@/lib/jobs";

// ── the runs read (see the header) ──
const RUNS_KEY = "rs.feed.runs";
const RUNS_KEEP = 500;
const RUNS_READ_MAX = 100;
const known = new Map<string, FeedRunInfo>();
/** runs already asked about (answered or not — a run the read did not return stays unnamed) */
const asked = new Set<string>();
const EMPTY: FeedRuns = new Map();
let snapshot: FeedRuns = EMPTY;
let seeded = false;
const listeners = new Set<() => void>();
const changed = () => {
  snapshot = new Map(known);
  listeners.forEach((l) => l());
};
const listen = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
const isInfo = (v: unknown): v is FeedRunInfo => {
  const o = v as Partial<FeedRunInfo> | null;
  return !!o && typeof o === "object" && typeof o.name === "string";
};
function seed(): void {
  if (seeded) return;
  seeded = true;
  try {
    const raw = JSON.parse(sessionStorage.getItem(RUNS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return;
    for (const pair of raw) {
      if (Array.isArray(pair) && typeof pair[0] === "string" && isInfo(pair[1])) {
        known.set(pair[0], pair[1]);
        asked.add(pair[0]);
      }
    }
    if (known.size) changed();
  } catch {
    // storage refused or unparseable: the reads fill it
  }
}
function keep(): void {
  try {
    sessionStorage.setItem(RUNS_KEY, JSON.stringify([...known].slice(-RUNS_KEEP)));
  } catch {
    // storage refused: kept for the page's life only
  }
}
type RunRow = { id: string; parent_run_id: string | null; workflow_id: string | null; workflow_slug: string | null; name: string | null };
async function readRuns(ids: string[]): Promise<void> {
  let todo = ids.filter((id) => !asked.has(id));
  // two rounds at most: the rows' runs, then the batches their children named
  for (let round = 0; round < 2 && todo.length; round++) {
    todo.forEach((id) => asked.add(id));
    const next: string[] = [];
    try {
      for (let i = 0; i < todo.length; i += RUNS_READ_MAX) {
        const { data } = await createClient()
          .from("workflow_runs")
          .select("id, parent_run_id, workflow_id, workflow_slug, name:definition->>name")
          .in("id", todo.slice(i, i + RUNS_READ_MAX));
        for (const r of (data ?? []) as RunRow[]) {
          const parent = r.parent_run_id ? r.parent_run_id.toLowerCase() : null;
          known.set(r.id.toLowerCase(), { parent, workflowId: r.workflow_id, slug: r.workflow_slug, name: typeof r.name === "string" ? r.name : "" });
          if (parent && !asked.has(parent)) next.push(parent);
        }
      }
    } catch {
      // a failed read: the rows stay their own runs, unnamed, until the next page
    }
    todo = [...new Set(next)];
  }
  keep();
  changed();
}

/** Every workflow run the rows name, read once (see the header). */
export function useFeedRuns(jobs: readonly Job[]): FeedRuns {
  const current = useSyncExternalStore(listen, () => snapshot, () => EMPTY);
  useEffect(() => seed(), []);
  const want = [...new Set(jobs.map((j) => feedRunOf(j)?.runId).filter((id): id is string => !!id && !asked.has(id)))].sort().join(",");
  useEffect(() => {
    if (want) void readRuns(want.split(","));
  }, [want]);
  return current;
}

// ── the view, per screen (README "Interactions": "The current choice should persist per screen") ──
const SHAPE_KEY = "rs.feed.shape";
const SIZE_KEY = "rs.feed.size";
function useFeedView(): [FeedShape, number, (s: FeedShape) => void, (z: number) => void] {
  const [shape, setShapeState] = useState<FeedShape>("rows");
  const [size, setSizeState] = useState<number>(DEFAULT_SIZE);
  // read after mount (the server render has no storage)
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const s = localStorage.getItem(SHAPE_KEY);
        if (s === "rows" || s === "square") setShapeState(s);
        const z = Number(localStorage.getItem(SIZE_KEY));
        if (localStorage.getItem(SIZE_KEY) !== null && Number.isInteger(z) && z >= 0 && z <= 4) setSizeState(z);
      } catch {
        // a private window: the defaults
      }
    });
  }, []);
  const setShape = useCallback((s: FeedShape) => {
    setShapeState(s);
    try {
      localStorage.setItem(SHAPE_KEY, s);
    } catch {
      // not kept
    }
  }, []);
  const setSize = useCallback((z: number) => {
    const v = Math.max(0, Math.min(4, z));
    setSizeState(v);
    try {
      localStorage.setItem(SIZE_KEY, String(v));
    } catch {
      // not kept
    }
  }, []);
  return [shape, size, setShape, setSize];
}

const toggled = <T,>(set: ReadonlySet<T>, v: T): Set<T> => {
  const next = new Set(set);
  if (next.has(v)) next.delete(v);
  else next.add(v);
  return next;
};

const ALL_STATUSES: readonly FeedStatus[] = ["done", "running", "failed"];

/** The Feed's empty words (the Feed as built, 2026-10-07 — the Hairline round draws no empty Feed). */
export const EMPTY_COPY = { none: "Nothing yet — runs from the agent and yours land here", filtered: "Nothing here" } as const;

export default function FeedNext({ initialCharacter = null }: { initialCharacter?: string | null } = {}) {
  const store = useFeedJobs();
  const runs = useFeedRuns(store.jobs);
  const characters = store.characters;
  const phone = useIsPhone();
  const [now] = useState(() => Date.now());
  const [shape, size, setShape, setSize] = useFeedView();
  const [order, setOrder] = useState<FeedOrder>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  // "Open in the Feed" from a character page (U5) lands on /feed?character=<id>: that character is the picked filter
  // (Fable's glue, 2026-10-12; the page reads the search param on the server and passes it in)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(initialCharacter ? [initialCharacter] : []));
  const [statuses, setStatuses] = useState<ReadonlySet<FeedStatus>>(() => new Set());
  const [openKey, setOpenKey] = useState<string | null>(null);

  const all = useMemo(() => feedItemsOf(store.jobs, runs, characters), [store.jobs, runs, characters]);
  const shown = useMemo(() => filterItems(all, picked, statuses), [all, picked, statuses]);
  const sections = useMemo(() => sectionsOf(shown, order, now), [shown, order, now]);
  // the lightbox walks the page: its order and filters, the finished outputs only
  const walk = useMemo(() => lightboxItemsOf(sections.flatMap((s) => s.items).filter((it) => it.status === "done" && it.url), all), [sections, all]);
  const filterChars = useMemo(() => filterCharactersOf(all, characters), [all, characters]);

  // the ambient: fixed per screen (a stable string — it never follows a hover)
  const still = ambientOf(all);
  useAmbient(still ? thumbUrl(still, 400) : null);

  // the item that left the set (a filter, a refresh) closes the lightbox
  useEffect(() => {
    if (openKey && !walk.some((x) => x.key === openKey)) queueMicrotask(() => setOpenKey(null));
  }, [openKey, walk]);
  // the open item stays in view under the lightbox (← → walk the page)
  useEffect(() => {
    if (!openKey) return;
    document.querySelector(`[data-key="${CSS.escape(openKey)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [openKey]);

  // Esc closes the filter (the lightbox owns Esc while it is open — its capture listener stops it)
  useEffect(() => {
    if (!filterOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFilterOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filterOpen]);

  const tools = useMemo(
    () => (
      <FeedTools
        shape={shape}
        filterOpen={filterOpen}
        phone={phone}
        onShape={() => setShape(shape === "rows" ? "square" : "rows")}
        onSmaller={() => setSize(size - 1)}
        onBigger={() => setSize(size + 1)}
        onFilter={() => setFilterOpen((o) => !o)}
      />
    ),
    [shape, size, filterOpen, phone, setShape, setSize],
  );
  useStripTools(tools);

  const open = (key: string) => {
    setFilterOpen(false);
    setOpenKey(key);
  };

  return (
    <div className="fd-root" data-testid="feed">
      <div className="fd-scroll" data-flush="1">
        {shown.length === 0 ? (
          <div className="fd-empty">{all.length === 0 ? EMPTY_COPY.none : EMPTY_COPY.filtered}</div>
        ) : (
          <FeedGrid sections={sections} shape={shape} size={size} phone={phone} openKey={openKey} onOpen={open} />
        )}
      </div>
      {filterOpen &&
        (phone ? (
          <FeedFilterSheet
            order={order}
            shape={shape}
            characters={filterChars}
            picked={picked}
            statuses={statuses}
            onOrder={setOrder}
            onShape={setShape}
            onSmaller={() => setSize(size - 1)}
            onBigger={() => setSize(size + 1)}
            onCharacter={(name) => setPicked((p) => phoneToggle(p, name.toLowerCase(), filterChars.map((c) => c.name.toLowerCase())))}
            onStatus={(s) => setStatuses((p) => phoneToggle(p, s, ALL_STATUSES))}
            onClose={() => setFilterOpen(false)}
          />
        ) : (
          <FeedFilter
            order={order}
            characters={filterChars}
            picked={picked}
            statuses={statuses}
            onOrder={setOrder}
            onCharacter={(name) => setPicked((p) => toggled(p, name.toLowerCase()))}
            onStatus={(s) => setStatuses((p) => toggled(p, s))}
            onClose={() => setFilterOpen(false)}
          />
        ))}
      <Lightbox items={walk} openKey={openKey} onOpen={setOpenKey} />
    </div>
  );
}
