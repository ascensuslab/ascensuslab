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
// AR5 (2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR5"; Daniel: "nobody can really delete — you can
// just move it from the feed to the saved … failed generations: fine [hidden]"): no failed card (feedItems feedJobsOf;
// useJobsFeed never reads one), no row in Trash. Select mode = Trending's parts (H3): the strip's `Select` (after Filter),
// a 44 px band under the strip with the set bar at its right — `{n} selected` · `Select all {n}` · `Clear` · the black
// `Move {n} to Trash` (desktop); the phone: the summary line atop the grid + the bottom action bar (Clear · Move {n} to
// Trash), the tab bar hidden. A click on a finished output picks its row; the lightbox stays shut while selecting. Move
// → POST /api/saved/trash: the rows leave the Feed and the lightbox rail at once, a toast `Moved 2 to Trash · Open`
// (→ Saved › Trash). Before phase-bk the route answers 503 { setup }: nothing moves, the toast says "The Trash migration
// is not applied yet — nothing was moved." Nothing is ever deleted; Saved › Trash has Restore.
// HS1 (2026-10-25 — opus5-changes/2026-10-25-hold-select/BRIEF.md; Daniel: "select needs to work when i hold down"): a
// 450 ms press and hold on a finished output enters Select mode with its row picked (src/lib/ui/useHold.ts — mouse and
// touch alike; the lightbox stays shut, the click after the hold is swallowed); a running output: nothing. In Select mode
// a hold is a click (a toggle). A short press still opens; a press that moves (a scroll, a drag) does nothing.
// FQ1 (2026-10-25 — opus5-changes/2026-10-25-feed-queued/BRIEF.md; Daniel: "shows in feed even what's queued but has an
// indicator that it's not yet being generated, and if it fails … not display there anymore or show something"): a
// QUEUED card per open run about a character with no row here yet (useFeedJobs → useQueuedRuns; queuedRuns.ts
// shownQueued) — at the top in time order, its foot line `Queued` → "{step} · {model}", the sweep; the run's row lands →
// the real card in its place (the same React key); failed → the card leaves and ONE toast `Run failed · {step}` · Open
// (→ /history/<run>; a batch: one per batch), only for a run whose card showed (no row of it here); cancelled → it
// leaves, no toast; a paused review stays (`Waiting for your review · Open`); a Studio Prepare that paused leaves.
// VT2 (2026-10-25 — designer round 11, design/handoff-view-tools-2026-10-25/CHANGES.md §2–§4, + Daniel's changes A and B;
// opus5-changes/2026-10-25-view-tools/BRIEF.md): the view tools left the header. Desktop: the Feed's own 44 px row under
// it (top 48, no background, the hairline) — `{n} outputs` left (the count the filters leave), Filter right (the popover
// under its button); in Select mode the set bar takes the row's left (`{n} selected` · Select all · Clear · the black Move
// to Trash) and Done sits at its right end — the row is always there, so entering the mode moves nothing (the grid starts
// at y 93, its last row clear of the floating control: bottom padding 68). The floating control (ViewTools.tsx): shape ·
// | · − · + · | · the sound (the app's one volume). NO Select button (change A): a pickable output's hover box enters the
// mode (FeedGrid), so does the hold (HS1); Done, Esc or Clear leave it. The phone: the page bar (top 52, 44 high,
// --m-glass + hairline: `{n} outputs`; in the mode `{n} selected` + Select all … Done), the corner control Filter · | ·
// Rows/Squares · | · the sound (hidden in the mode, under the sheet, stepping up over a toast — hairline.css), the Filter
// sheet without Rows / Squares; the tile size by a two-finger pinch on the grid (the sheet's line says so).
// VT3 (2026-10-26 — opus5-changes/2026-10-26-corner-filter/BRIEF.md; Daniel: "put the filter also in the bottom right like
// the + − sound and view"): the desktop's Filter left the row — the corner control reads Filter (its count badge) · | ·
// shape · − · + · | · sound, the phone's order with − / +; the popover opens ABOVE the control, right-aligned to it (8 px
// gap; FeedFilter filterPopStyle from the control's rect) and closes as before (a click outside, Esc). The row keeps
// `{n} outputs` — in Select mode the set bar and Done; nothing else. The phone: unchanged.
// SP1 (2026-10-25 — opus5-changes/2026-10-25-select-paint/BRIEF.md; Daniel: "there is still no hold down mouse button to
// keep selecting, and also when I deselect the last selected item it should automatically go back to hover-to-select
// first"): a mouse press on an output that moves past 8 px PAINTS (FeedGrid / useHold usePaint) — the first output takes
// the opposite of its state (outside the mode: the mode on with its row, as the hold), every output entered the same;
// the lightbox stays shut. The empty set leaves the mode (useHold selectModeOn): unpicking the last row (a click, a paint,
// Clear — the phone's too — or Move to Trash emptying the set) brings `{n} outputs` + Filter and the hover boxes back.
// MP1 (2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §B; Daniel: "in character history more content
// doesnt load"): the Feed read the newest 100 rows (+ the last 100 of each kind) and stopped. A sentinel after the last
// section inside .fd-scroll (.fd-more, useMoreSentinel: root = .fd-scroll, 800 px below its edge) reads the next 100
// OLDER rows (useJobsFeed loadOlder) of what the filter asks for (olderRows olderTargetOf: the one picked character —
// a name or /feed?character=<id> — else everything; the Filter has no kind toggle, so no kind); the older rows simply
// extend the day sections. "Reading…" while it reads (History's word), else empty and 0 px high. Status = Running alone
// reads no older pages (running rows are the newest; paging could only find none). The link /feed?character=<id> now
// filters too: the id becomes the saved character's name (pickedNamesOf — filterItems matches names; before, an id
// never matched and the link showed "Nothing here").
// DL1 (2026-10-27 — opus5-changes/2026-10-27-download-set/BRIEF.md; docs/HAIRLINE_2026-10.md §12): `Download {n}` before
// `Move {n} to Trash` on the set bar (the phone: the icon beside it) — the set's rows as a zip of the originals, 50
// files / 500 MB a zip (useDownloadSet; one file downloads directly); "Zipping…" while it runs; Select mode stays on.
// SO1 (2026-10-28 — opus5-changes/2026-10-28-save-outputs/BRIEF.md §C §D5; Daniel: "also there should be a way to
// manually save stuff to any saved folder from lightbox"): the lightbox's rail (and the phone's details sheet) gets
// `Save to…` on a finished output — a pointer to its ROW in any Saved folder (saved: target "output"; the line `Saved to
// … · Open` is the rail's; the page adds a toast, nothing else moves). The set bar: `Save to…` (SetSaveButton; the phone: the
// bookmark) between Download and Move to Trash — the picker with the set's rows; after the save the toast `Saved {n} to
// Anna / best` · Open; Select mode STAYS on (nothing moved). Only finished rows save (a row not done is left out —
// "{n} not finished, left out" in the toast). Nothing is copied, nothing is spent.
// LG1 (2026-10-28 — opus5-changes/2026-10-28-feed-lag/BRIEF.md §C): the handlers the grid hands every tile (open, the
// toggle, the hold, the paint) keep their identity across renders — they find the item through a ref of `all` — so the
// memoized FeedGrid / FeedTile skip what did not change (a Realtime event re-renders its row's tiles only).
// The runs read (was useRunParents, 2026-10-07): every workflow run the rows name (params.workflow.runId) is read once —
// workflow_runs (RLS select-own; ≤ 100 ids a read): its batch (parent_run_id), its workflow's id / slug and name (the
// run's definition) — then the batches the children named; kept for the page's life and in sessionStorage (a run's
// batch and definition never change), so a batch paints as one group and its name from the snapshot on.
// WD1 (2026-11-06 — docs/TEAM.md "Who did it"): the runs read also takes who started the run and when (started_by,
// created_at — a database without the column answers 42703: read again without it, never asked for again this page; a stored
// entry from before WD1 has no `startedBy` key and is read again). In TEAM MODE the finished rows no run stands for (a Studio
// carousel's slides, a Playground model run) are read once more for their own started_by (useFeedRowStarters — only the rows
// that carry one come back). The lightbox's last Info row is then "By | daniel · 5 Nov" (feedItems starterOf + team.ts
// whoRowOf); an individual account reads nothing more and its lightbox is exactly as before. Never on a tile.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useFeedJobs } from "@/components/feed/useFeedJobs";
import { feedRunOf } from "@/components/feed/jobsView";
import FeedGrid from "@/components/feed/FeedGrid";
import FeedFilter, { FILTER_COPY, FeedFilterSheet, feedFilterCount, phoneToggle } from "@/components/feed/FeedFilter";
import Lightbox from "@/components/lightbox/Lightbox";
import {
  DEFAULT_SIZE,
  ambientOf,
  feedItemsOf,
  feedJobsOf,
  feedSelOf,
  filterCharactersOf,
  filterItems,
  lightboxItemsOf,
  sectionsOf,
  rowIdOf,
  selectAllRows,
  selectableItem,
  setRow,
  starterOf,
  toggleRow,
  type FeedItem,
  type FeedOrder,
  type FeedRunInfo,
  type FeedRuns,
  type FeedShape,
  type FeedStatus,
} from "@/components/feed/feedItems";
import { FilterTool, ShapeZoomTools, SoundTool, ViewToolsView, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { QUEUED_COPY, failedToastOf, queuedParentsOf, shownQueued, type EndedRun } from "@/components/feed/queuedRuns";
import { useAmbient } from "@/components/shell/Ambient";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { selectModeOn } from "@/lib/ui/useHold";
import { PhoneSelBarFrame, SetBarFrame } from "@/components/trending/TrendingSelect";
import { TR_COPY } from "@/components/trending/trendingModel";
import { moveToTrash } from "@/components/saved/useSaved";
import SavePicker, { Glyph } from "@/components/saved/SavePicker";
import { PhoneSetDownloadButton, PhoneSetSaveButton, SetDownloadButton, SetSaveButton } from "@/components/saved/SetButtons";
import { savedHref, type LbSaved } from "@/components/saved/SaveRows";
import { SAVED_COPY } from "@/lib/saved/model";
import { leftOutWords } from "@/lib/downloadSet";
import { useDownloadSet } from "@/components/feed/useDownloadSet";
import { toast } from "@/components/ui/feedback";
import { TRASH_COPY, TRASH_ERR } from "@/lib/saved/trashModel";
import { createClient } from "@/lib/supabase/client";
import { olderTargetOf, pickedNamesOf } from "@/components/feed/olderRows";
import { useMoreSentinel } from "@/lib/ui/useMoreSentinel";
import { ACT_COPY } from "@/components/history/HistoryViews";
import { thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import type { Job } from "@/lib/jobs";
import { missingColumn, peopleNames, whoRowOf } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";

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
// WD1: an entry stored before WD1 (no `startedBy` key) is not seeded — the read asks for it again, with who started it
const isInfo = (v: unknown): v is FeedRunInfo => {
  const o = v as Partial<FeedRunInfo> | null;
  return !!o && typeof o === "object" && typeof o.name === "string" && "startedBy" in o;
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
type RunRow = { id: string; parent_run_id: string | null; workflow_id: string | null; workflow_slug: string | null; name: string | null; started_by?: string | null; created_at?: string | null };
const RUN_COLS_BASE = "id, parent_run_id, workflow_id, workflow_slug, name:definition->>name";
/** WD1: + who started it and when (phase-by's started_by) */
const RUN_COLS_BY = `${RUN_COLS_BASE}, started_by, created_at`;
/** WD1: false once the database answered that started_by is not there (the page's life) */
let runsByCol = true;
async function readRuns(ids: string[]): Promise<void> {
  let todo = ids.filter((id) => !asked.has(id));
  // two rounds at most: the rows' runs, then the batches their children named
  for (let round = 0; round < 2 && todo.length; round++) {
    todo.forEach((id) => asked.add(id));
    const next: string[] = [];
    try {
      for (let i = 0; i < todo.length; i += RUNS_READ_MAX) {
        const part = todo.slice(i, i + RUNS_READ_MAX);
        const read = (cols: string) => createClient().from("workflow_runs").select(cols).in("id", part);
        let { data, error } = await read(runsByCol ? RUN_COLS_BY : RUN_COLS_BASE);
        if (error && runsByCol && missingColumn(error, "started_by")) {
          runsByCol = false; // WD1: no started_by on this database — the runs as before
          ({ data, error } = await read(RUN_COLS_BASE));
        }
        for (const r of (data ?? []) as unknown as RunRow[]) {
          const parent = r.parent_run_id ? r.parent_run_id.toLowerCase() : null;
          known.set(r.id.toLowerCase(), {
            parent, workflowId: r.workflow_id, slug: r.workflow_slug, name: typeof r.name === "string" ? r.name : "",
            startedBy: typeof r.started_by === "string" && r.started_by ? r.started_by : null,
            at: typeof r.created_at === "string" ? r.created_at : null,
          });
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

// ── WD1: who started the rows no run stands for (generations.started_by) — TEAM MODE only, each row asked once ──
const rowStarters = new Map<string, string>();
const rowsAsked = new Set<string>();
/** false once the database answered that generations.started_by is not there (the page's life) */
let rowsByCol = true;
/** → whether anyone new was found */
async function readRowStarters(ids: readonly string[]): Promise<boolean> {
  const todo = ids.filter((id) => !rowsAsked.has(id));
  if (!todo.length || !rowsByCol) return false;
  todo.forEach((id) => rowsAsked.add(id));
  let found = false;
  try {
    for (let i = 0; i < todo.length; i += RUNS_READ_MAX) {
      const { data, error } = await createClient().from("generations").select("id, started_by").in("id", todo.slice(i, i + RUNS_READ_MAX)).not("started_by", "is", null);
      if (error) {
        if (missingColumn(error, "started_by")) rowsByCol = false;
        break;
      }
      for (const r of (data ?? []) as { id: string; started_by: string | null }[]) {
        if (typeof r.started_by === "string" && r.started_by) {
          rowStarters.set(r.id, r.started_by);
          found = true;
        }
      }
    }
  } catch {
    // a failed read: those rows show no By row
  }
  return found;
}

/** WD1: the finished rows with no workflow run (feedRunOf null) → who started them, read once each — `on` = team mode (an
 *  individual account reads nothing). Only the rows that carry a started_by come back. */
export function useFeedRowStarters(jobs: readonly Job[], on: boolean): ReadonlyMap<string, string> {
  const [snap, setSnap] = useState<ReadonlyMap<string, string>>(() => new Map(rowStarters));
  const want = on
    ? [...new Set(jobs.filter((j) => j.status === "done" && !!j.dbId && !feedRunOf(j) && !rowsAsked.has(j.dbId)).map((j) => j.dbId as string))].sort().join(",")
    : "";
  useEffect(() => {
    if (want) void readRowStarters(want.split(",")).then((found) => found && setSnap(new Map(rowStarters)));
  }, [want]);
  return snap;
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

/** VT2: a pinch steps the size once the fingers' span changes by this factor (and again from there) */
const PINCH_STEP = 1.25;

/** the Status toggles (AR5: a failed row never shows in the Feed — Finished · Running) */
const ALL_STATUSES: readonly FeedStatus[] = ["done", "running"];
const NO_ROWS: ReadonlySet<string> = new Set();



/** The Feed's empty words (the Feed as built, 2026-10-07 — the Hairline round draws no empty Feed). */
export const EMPTY_COPY = { none: "Nothing yet — runs from the agent and yours land here", filtered: "Nothing here" } as const;

export default function FeedNext({ initialCharacter = null, trashReady = false }: { initialCharacter?: string | null; trashReady?: boolean } = {}) {
  const router = useRouter();
  // FQ1: a run whose queued card showed (no row of it here) failed → ONE toast (a batch: one per batch); cancelled: none
  const toasted = useRef<Set<string>>(new Set());
  const onRunEnded = useCallback(
    (e: EndedRun, hasRow: boolean) => {
      const t = failedToastOf(e, hasRow);
      if (!t || toasted.current.has(t.key)) return;
      toasted.current.add(t.key);
      toast({ kind: "err", title: t.title, action: { label: QUEUED_COPY.open, run: () => router.push(t.href) } });
    },
    [router],
  );
  const store = useFeedJobs(trashReady, onRunEnded);
  // AR5: the rows this page moved to Trash (out at once; the route answers, Realtime follows)
  const [gone, setGone] = useState<ReadonlySet<string>>(NO_ROWS);
  const jobs = useMemo(() => feedJobsOf(store.jobs, gone), [store.jobs, gone]);
  // FQ1: the runs that draw a queued card (no row of theirs among the rows)
  const queued = useMemo(() => shownQueued(store.queued, jobs), [store.queued, jobs]);
  const queuedParents = useMemo(() => queuedParentsOf(store.queued), [store.queued]);
  const runs = useFeedRuns(jobs);
  // WD1: who started each output — team mode only (the people the seed names; the rows no run stands for read once)
  const team = useTeam();
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const rowsBy = useFeedRowStarters(jobs, team.mode);
  const byOf = useCallback(
    (it: FeedItem) => {
      const s = starterOf(it, runs, rowsBy);
      return s ? whoRowOf(team.mode, s.by, people, s.at) : null;
    },
    [runs, rowsBy, team.mode, people],
  );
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

  const all = useMemo(() => feedItemsOf(jobs, runs, characters, queued, queuedParents), [jobs, runs, characters, queued, queuedParents]);
  // MP1: the picked set as filterItems matches it (a character id from the link → her name)
  const pickedNames = useMemo(() => pickedNamesOf(picked, characters), [picked, characters]);
  const shown = useMemo(() => filterItems(all, pickedNames, statuses), [all, pickedNames, statuses]);
  const sections = useMemo(() => sectionsOf(shown, order, now), [shown, order, now]);
  // the lightbox walks the page: its order and filters, the finished outputs only
  const walk = useMemo(() => lightboxItemsOf(sections.flatMap((s) => s.items).filter((it) => it.status === "done" && it.url), all, team.mode ? byOf : undefined), [sections, all, team.mode, byOf]);
  const filterChars = useMemo(() => filterCharactersOf(all, characters), [all, characters]);
  // LG1: the latest items for the tiles' stable handlers (see the header) — set before the browser paints
  const allRef = useRef(all);
  useLayoutEffect(() => {
    allRef.current = all;
  }, [all]);
  const itemOf = useCallback((key: string) => allRef.current.find((x) => x.key === key), []);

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

  // ── Select mode (AR5 — see the header): the selected ROWS; null or empty = off (SP1: the empty set leaves the mode) ──
  const [sel, setSel] = useState<ReadonlySet<string> | null>(null);
  const selOn = selectModeOn(sel);
  const set = useMemo(() => feedSelOf(sel ?? NO_ROWS, all, shown), [sel, all, shown]);
  const [moving, setMoving] = useState(false);
  // DL1: Download {n} — the set's rows as a zip of the originals (one file: directly); Select mode stays on
  const dl = useDownloadSet();
  const downloadSet = () => void dl.download(set.rows);
  // VT2: the mode's way out — Done (the row's right end / the phone's page bar), Esc, Clear on the desktop
  const endSelect = useCallback(() => setSel(null), []);
  const onToggle = useCallback((key: string) => {
    const it = itemOf(key);
    if (it) setSel((s) => (s ? toggleRow(s, it) : s));
  }, [itemOf]);
  // HS1: a hold on a finished output — Select mode on, its row picked (false: nothing taken, the release clicks)
  const onHold = useCallback((key: string) => {
    const it = itemOf(key);
    if (!it || !selectableItem(it)) return false;
    setOpenKey(null);
    setFilterOpen(false);
    setSel(toggleRow(NO_ROWS, it));
  }, [itemOf]);
  // SP1: a paint over an output — its row set in or out (the mode is on: the paint's first output went through the hold's
  // own action; a paint that empties the set ends it)
  const onPaint = useCallback((key: string, value: boolean) => {
    const it = itemOf(key);
    if (it) setSel((s) => (s ? setRow(s, it, value) : s));
  }, [itemOf]);
  const selectAll = () => setSel((s) => (s ? selectAllRows(s, shown) : s));
  // Clear empties the set — and the empty set leaves the mode (SP1: the phone's Clear too)
  const clearSel = endSelect;
  // Esc leaves the mode (the open Filter takes its own Esc first)
  useEffect(() => {
    if (!selOn || filterOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setSel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selOn, filterOpen]);
  // SO1: Save to… — the set's finished rows into a folder (the picker; Select mode stays on)
  const [saveAt, setSaveAt] = useState<DOMRect | null | undefined>(undefined);
  const saveRows = useMemo(() => {
    const done = new Set(all.filter((it) => selectableItem(it)).map(rowIdOf));
    return { rows: set.rows.filter((r) => done.has(r)), left: set.rows.filter((r) => !done.has(r)).length };
  }, [all, set.rows]);
  const onSetSaved = (d: { folder: { id: string | null; path: string } }) => {
    setSaveAt(undefined);
    const id = d.folder.id;
    toast({
      kind: "ok",
      title: SAVED_COPY.savedN(set.n, d.folder.path),
      ...(saveRows.left ? { detail: leftOutWords(saveRows.left) } : {}),
      ...(id ? { action: { label: SAVED_COPY.open, run: () => router.push(savedHref(id)) } } : {}),
    });
  };
  // the lightbox's Save to… (the rail's own line says where; a toast besides — nothing else moves)
  const lbSaved: LbSaved = { target: "output", onSaved: (_ids, folder) => toast({ kind: "ok", title: SAVED_COPY.savedTo(folder.path) }) };
  const move = async () => {
    const rows = set.rows;
    const n = set.n;
    if (!rows.length || moving) return;
    // before phase-bk: nothing is asked of the route — the soft failure in words, the selection kept
    if (!trashReady) {
      toast({ kind: "err", title: TRASH_COPY.notMoved, detail: TRASH_ERR.missing });
      return;
    }
    setMoving(true);
    try {
      await moveToTrash(rows);
      setGone((g) => new Set([...g, ...rows]));
      store.dropRows(rows);
      // the set left the Feed: the empty set leaves the mode (SP1)
      setSel(null);
      toast({ kind: "ok", title: TRASH_COPY.moved(n), action: { label: TRASH_COPY.open, run: () => router.push("/saved?folder=trash") } });
    } catch (e) {
      // before phase-bk: "The Trash migration is not applied yet — nothing was moved." (the route's 503 words)
      toast({ kind: "err", title: TRASH_COPY.notMoved, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setMoving(false);
    }
  };
  useHideTabBar(phone && selOn);

  // VT3: the Filter's popover sits above the corner control (the control's rect when it opens; the phone: the sheet)
  const [filterAt, setFilterAt] = useState<{ right: number; top: number } | null>(null);
  const toggleFilter = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.closest(".vt")?.getBoundingClientRect();
    setFilterAt(r ? { right: r.right, top: r.top } : null);
    setFilterOpen((o) => !o);
  };
  // VT2 + VT3: the floating control — Filter · | · shape · − · + · | · sound (the phone: Filter · | · Rows/Squares · | · sound)
  const fCount = feedFilterCount(order, pickedNames, statuses);
  const flipShape = () => setShape(shape === "rows" ? "square" : "rows");
  useViewTools(
    <ViewToolsView phone={phone}>
      <FilterTool count={fCount} open={filterOpen} onFilter={toggleFilter} />
      <VtDivider />
      <ShapeZoomTools phone={phone} square={shape === "square"} onShape={flipShape} onSmaller={() => setSize(size - 1)} onBigger={() => setSize(size + 1)} atMin={size <= 0} atMax={size >= 4} />
      <VtDivider />
      <SoundTool phone={phone} />
    </ViewToolsView>,
  );
  // the phone: a two-finger pinch on the grid steps the size (the sheet's line; − / + are not on the phone — open point 2)
  const pinch = useRef<number | null>(null);
  const span = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const pinchHandlers = phone
    ? {
        onTouchStart: (e: React.TouchEvent) => {
          pinch.current = e.touches.length === 2 ? span(e.touches) : null;
        },
        onTouchMove: (e: React.TouchEvent) => {
          if (e.touches.length !== 2 || pinch.current === null) return;
          const d = span(e.touches);
          const r = d / pinch.current;
          if (r > PINCH_STEP || r < 1 / PINCH_STEP) {
            setSize(size + (r > 1 ? 1 : -1));
            pinch.current = d;
          }
        },
        onTouchEnd: () => {
          pinch.current = null;
        },
      }
    : {};

  const open = useCallback((key: string) => {
    setFilterOpen(false);
    setOpenKey(key);
  }, []);
  const verbOff = set.n === 0 || moving;

  // MP1: the older pages under the filter (see the header) — the sentinel after the last section
  const target = useMemo(() => olderTargetOf(picked, characters), [picked, characters]);
  const runningOnly = statuses.size === 1 && statuses.has("running");
  const olderState = store.olderOf(target.kind, target.characterId);
  const { loadOlder } = store;
  const readOlder = useCallback(() => loadOlder(target), [loadOlder, target]);
  const sentinel = useMoreSentinel(".fd-scroll", !runningOnly && olderState === "more", readOlder);

  const outputsN = shown.filter((it) => !it.queued).length;
  return (
    <div className="fd-root" data-testid="feed" data-select={selOn ? "on" : undefined}>
      {!phone && (
        <div className="tr-root">
          <div className="fd-row" data-feed-row>
            {selOn ? (
              <SetBarFrame n={set.n} hidden={set.hidden} allN={set.allN} none={TRASH_COPY.selectNone} onSelectAll={selectAll} onClear={clearSel}>
                <SetDownloadButton n={set.n} busy={dl.busy} onClick={downloadSet} />
                <SetSaveButton n={saveRows.rows.length} onClick={(r) => setSaveAt(r)} />
                <button type="button" className="tr-copyset" aria-disabled={verbOff} title={TRASH_COPY.moveTip} onClick={verbOff ? undefined : () => void move()} data-move-trash>
                  {Glyph.trash(14)}
                  {TRASH_COPY.move(set.n)}
                </button>
              </SetBarFrame>
            ) : (
              <span className="fd-count" data-feed-count>
                {FILTER_COPY.outputs(outputsN)}
              </span>
            )}
            <span className="sp" />
            {selOn && (
              <button type="button" className="tr-select fd-done" title={FILTER_COPY.doneTip} onClick={endSelect} data-select-done>
                {FILTER_COPY.done}
              </button>
            )}
          </div>
        </div>
      )}
      {phone && (
        <div className="fd-pbar" data-feed-pbar data-sel-summary={selOn ? "" : undefined}>
          {selOn ? (
            <>
              <span className="l on" data-sel-line>
                {set.n ? TR_COPY.selected(set.n, set.hidden) : TRASH_COPY.selectNonePhone}
              </span>
              <button type="button" className="all" aria-disabled={set.allN === 0} onClick={set.allN ? selectAll : undefined} data-select-all>
                {TR_COPY.selectAll(set.allN)}
              </button>
            </>
          ) : (
            <span className="l" data-feed-count>
              {FILTER_COPY.outputs(outputsN)}
            </span>
          )}
          <span className="sp" />
          {selOn && (
            <button type="button" className="done" onClick={endSelect} data-select-done>
              {FILTER_COPY.done}
            </button>
          )}
        </div>
      )}
      <div className="fd-scroll" data-flush="1" {...pinchHandlers}>
        {shown.length === 0 ? (
          <div className="fd-empty">{all.length === 0 ? EMPTY_COPY.none : EMPTY_COPY.filtered}</div>
        ) : (
          <FeedGrid sections={sections} shape={shape} size={size} phone={phone} openKey={openKey} onOpen={open} select={selOn} selectedRows={sel ?? NO_ROWS} onToggle={onToggle} onHold={onHold} onPaint={onPaint} />
        )}
        {all.length > 0 && (
          <div className="fd-more" data-testid="feed-more" ref={sentinel}>
            {olderState === "loading" && !runningOnly ? ACT_COPY.loadingOlder : null}
          </div>
        )}
      </div>
      {selOn && phone && (
        <div className="tr-root">
          <PhoneSelBarFrame n={set.n} onClear={clearSel}>
            <PhoneSetDownloadButton n={set.n} busy={dl.busy} label={TRASH_COPY.download(set.n)} onClick={downloadSet} />
            <PhoneSetSaveButton n={saveRows.rows.length} onClick={() => setSaveAt(null)} />
            <button type="button" className="pri" aria-disabled={verbOff} onClick={verbOff ? undefined : () => void move()} data-move-trash>
              {Glyph.trash(16)}
              <span className="t">{TRASH_COPY.move(set.n)}</span>
            </button>
          </PhoneSelBarFrame>
        </div>
      )}
      {filterOpen &&
        (phone ? (
          <FeedFilterSheet
            order={order}
            characters={filterChars}
            picked={pickedNames}
            statuses={statuses}
            onOrder={setOrder}
            onCharacter={(name) => setPicked((p) => phoneToggle(pickedNamesOf(p, characters), name.toLowerCase(), filterChars.map((c) => c.name.toLowerCase())))}
            onStatus={(s) => setStatuses((p) => phoneToggle(p, s, ALL_STATUSES))}
            onClose={() => setFilterOpen(false)}
          />
        ) : (
          <FeedFilter
            order={order}
            characters={filterChars}
            picked={pickedNames}
            statuses={statuses}
            onOrder={setOrder}
            onCharacter={(name) => setPicked((p) => toggled(pickedNamesOf(p, characters), name.toLowerCase()))}
            onStatus={(s) => setStatuses((p) => toggled(p, s))}
            onClose={() => setFilterOpen(false)}
            anchor={filterAt}
          />
        ))}
      {selOn && saveAt !== undefined && saveRows.rows.length > 0 && (
        <SavePicker mode={{ kind: "save", ids: [], characterId: null, outputs: saveRows.rows }} anchor={saveAt} phone={phone} onClose={() => setSaveAt(undefined)} onDone={onSetSaved} />
      )}
      <Lightbox items={walk} openKey={selOn ? null : openKey} onOpen={setOpenKey} saved={lbSaved} />
    </div>
  );
}
