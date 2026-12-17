"use client";

// The Feed: see everything produced, newest first; open any output. Nothing here generates.
// The data layer: useFeedJobs (useJobsFeed — the snapshot, Realtime, the older pages — and the characters) + the runs read
// below. On top:
//   - FeedGrid: a full-bleed scroller under the glass strip; the grid's rows / squares and size persist
//     ("rs.feed.shape" / "rs.feed.size").
//   - The desktop's 44 px row under the header: `{n} outputs` (the count the filters leave); in Select mode the set bar
//     (`{n} selected` · Select all · Clear · Download · Save to… · Move to Trash) and Done at its right end — the row is
//     always there, so entering the mode moves nothing. The floating corner control (ViewTools.tsx): Filter (its count
//     badge) · | · shape · − · + · | · the sound; the Filter popover opens ABOVE it (FeedFilter filterPopStyle) and closes
//     on a click outside or Esc. The phone: the page bar, the corner control Filter · | · Rows/Squares · | · sound, the
//     Filter sheet; the tile size by a two-finger pinch on the grid.
//   - the Lightbox over everything, walking the finished outputs in the page's order and filters; its rail (and the
//     phone's details sheet) has `Save to…` on a finished output — a pointer to its ROW in any Saved folder.
//   - the ambient: the newest finished output's still (useAmbient — the shell's default reads the same).
// - No failed card (feedItems feedJobsOf), no row in Trash. Select mode: a pickable output's hover box, a 450 ms hold
//   (src/lib/ui/useHold.ts — the click after the hold is swallowed) or a mouse paint past 8 px (usePaint) enters it with
//   its row picked; in the mode a click / hold toggles a row; the lightbox stays shut. Done, Esc, Clear or the empty set
//   leave it. Move → POST /api/saved/trash: the rows leave the Feed and the lightbox rail at once, a toast `Moved 2 to
//   Trash · Open` (→ Saved › Trash). Without the Trash migration the route answers 503 { setup }: nothing moves. Nothing
//   is ever deleted; Saved › Trash has Restore. Download {n} = the set's rows as a zip of the originals (useDownloadSet).
//   Save to… keeps the mode on; only finished rows save; nothing is copied, nothing is spent.
// - SV1 (2026-12-03): the saved marks (useSavedMarks — saved_items of the finished rows here, read once each; named
//   through the Saved tree): a saved output wears the saved tag (its folders in the tooltip); the desktop's quick Save
//   on a tile (its hover button, or the saved tag) opens the folder picker there, starting on the output's
//   "<her folder>/Generations" (quickSaveHomeOf). Every save from this page (the quick Save, the set bar's, the
//   lightbox's) marks its rows at once and reads them again.
// - A QUEUED card per open run about a character with no row here yet (useFeedJobs → useQueuedRuns; queuedRuns.ts
//   shownQueued) — at the top in time order, its foot line `Queued` → "{step} · {model}"; the run's row lands → the real
//   card in its place (the same React key); failed → the card leaves and ONE toast `Run failed · {step}` · Open (a batch:
//   one per batch), only for a run whose card showed; cancelled or paused → it leaves, no toast.
// - Paging: a sentinel after the last section inside .fd-scroll (useMoreSentinel, 800 px below its edge) reads the next
//   100 OLDER rows (useJobsFeed loadOlder) of what the filter asks for (olderRows olderTargetOf: the one picked character
//   and / or the person picked under Made by, else everything). Status = Running alone reads no older pages. /feed?character=<id> filters too (pickedNamesOf turns
//   the id into her name — filterItems matches names).
// - The handlers the grid hands every tile keep their identity across renders (they find the item through a ref of
//   `all`), so the memoized FeedGrid / FeedTile skip what did not change.
// - The runs read (useFeedRuns.ts — Made with and Saved share it): every workflow run the rows name (params.workflow.runId)
//   is read once — workflow_runs (RLS select-own; ≤ 100 ids a read): its batch (parent_run_id), its workflow's id / slug
//   and name — then the batches the children named; kept for the page's life and in sessionStorage (a run's batch and
//   definition never change), so a batch paints as one group from the snapshot on. It also takes who started the run and
//   when (started_by, created_at — a database without the column answers 42703: read again without it) and, SB2, what
//   its outputs were made from (the lightbox's Original, Side by side's). In TEAM MODE the finished rows no run stands
//   for are read once more for their own started_by (useFeedRowStarters). The lightbox's last Info row is then "By |
//   daniel · 5 Nov" (docs/TEAM.md); FT1 (2026-11-29): the finished tiles wear the same name and day as Saved's small
//   tag bottom-left (withByTags — team mode only; no extra read).
// - UF1 (2026-12-14, the owner: "make sure i can filter all generations by user too"): the Filter's Made by (team mode
//   only) — Saved's people dropdown (lib/filters/people peopleRowsOf: Everyone, then one person; no shared login). A
//   tile matches by the same person as its By tag (starterOf); an output whose maker is not recorded (before the team's
//   own logins, 2026-11-05) shows only under Everyone. A person picked → the older pages read that person's rows on the
//   server (generations.started_by, docs/changes/2026-12-14-feed-user-filter-uf1.md).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LbContent } from "@/components/contentMenu/registry";
import { picBarOf } from "@/components/contentMenu/contentModel";
import { posterUrlOf } from "@/lib/poster";
import { useRouter } from "next/navigation";
import { useFeedJobs } from "@/components/feed/useFeedJobs";
import { feedRunOf } from "@/components/feed/jobsView";
import FeedGrid from "@/components/feed/FeedGrid";
import OriginalsView from "@/components/originals/OriginalsView";
import FeedFilter, { FILTER_COPY, FeedFilterSheet, feedFilterCount, phoneToggle } from "@/components/feed/FeedFilter";
import Lightbox from "@/components/lightbox/Lightbox";
import CompareLightbox from "@/components/lightbox/CompareLightbox";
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
  byTagOf,
  withByTags,
  type FeedItem,
  type FeedOrder,
  type FeedShape,
  type FeedKind,
  type FeedStatus,
} from "@/components/feed/feedItems";
import { FilterTool, ShapeZoomTools, SoundTool, ViewToolsView, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { QUEUED_COPY, failedToastOf, queuedParentsOf, shownQueued, type EndedRun } from "@/components/feed/queuedRuns";
import { useAmbient } from "@/components/shell/Ambient";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { selectModeOn } from "@/lib/ui/useHold";
import { PhoneSelBarFrame, SetBarFrame } from "@/components/trending/TrendingSelect";
import { TR_COPY } from "@/components/trending/trendingModel";
import { findSavedOutputs, moveToTrash, useSavedTree } from "@/components/saved/useSaved";
import { quickSaveHomeOf, savedFolderOf, savedInOf, useSavedMarks } from "@/components/feed/useSavedMarks";
import { unsaveNow } from "@/components/saved/unsave";
import SavePicker, { Glyph, type PickerDone } from "@/components/saved/SavePicker";
import { PhoneSetCompareButton, PhoneSetDownloadButton, PhoneSetSaveButton, SetCompareButton, SetDownloadButton, SetSaveButton } from "@/components/saved/SetButtons";
import { savedHref, type LbSaved } from "@/components/saved/SaveRows";
import { SAVED_COPY } from "@/lib/saved/model";
import { splitDetailOf } from "@/lib/saved/saveSplit";
import { leftOutWords } from "@/lib/downloadSet";
import { useDownloadSet } from "@/components/feed/useDownloadSet";
import { toast } from "@/components/ui/feedback";
import { TRASH_COPY, TRASH_ERR } from "@/lib/saved/trashModel";
import { createClient } from "@/lib/supabase/client";
import { olderTargetOf, pickedNamesOf } from "@/components/feed/olderRows";
import { useMoreSentinel } from "@/lib/ui/useMoreSentinel";
import { useScrollPlace } from "@/lib/ui/useScrollPlace";
import { ACT_COPY } from "@/components/history/HistoryViews";
import { thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import { isLiteParams, type Job } from "@/lib/jobs";
import { missingColumn, peopleNames, saverName, whoRowOf } from "@/lib/team";
import { peopleRowsOf } from "@/lib/filters/people";
import { useTeam } from "@/lib/useTeam";
import { feedEntryId } from "@/lib/trash/model";
import { offerUndo } from "@/lib/trash/undo";
import { RUNS_READ_MAX, useFeedRuns } from "@/components/feed/useFeedRuns";
import { useCleanKept } from "@/components/feed/useCleanKept";
import { KEPT_TAG_COPY } from "@/lib/outfitClean/keptTag";
import { useCtGate } from "@/components/ctExport/useCtStatus";
import { useCtTiles } from "@/components/ctExport/useCtTiles";
import { CtSendButton } from "@/components/ctExport/CtMark";
import HoverTips, { tipAttrs } from "@/components/ui/HoverTips";
import { TOOL_HINTS } from "@/lib/toolHints";
import { rowCharacterOf } from "@/lib/saved/model";

// ── the runs read: useFeedRuns.ts (SB2 — shared with Made with and Saved) ──
export { useFeedRuns };

// ── who started the rows no run stands for (generations.started_by) — TEAM MODE only, each row asked once ──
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

/** the finished rows with no workflow run (feedRunOf null) → who started them, read once each — `on` = team mode (an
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

// ── CT2b: the finished rows' image_urls (the CT's media_index is the file's place THERE — a swap row's Job shows its
// graded files only), read once each and only on the agency gate (an account off it reads nothing) ──
const rowFiles = new Map<string, readonly (string | null)[]>();
const filesAsked = new Set<string>();
async function readRowFiles(ids: readonly string[]): Promise<boolean> {
  const todo = ids.filter((id) => !filesAsked.has(id));
  if (!todo.length) return false;
  todo.forEach((id) => filesAsked.add(id));
  let found = false;
  let i = 0;
  try {
    for (; i < todo.length; i += RUNS_READ_MAX) {
      const { data, error } = await createClient().from("generations").select("id, image_urls").in("id", todo.slice(i, i + RUNS_READ_MAX));
      if (error) break;
      for (const r of (data ?? []) as { id: string; image_urls: (string | null)[] | null }[]) {
        if (Array.isArray(r.image_urls)) {
          rowFiles.set(r.id, r.image_urls);
          found = true;
        }
      }
    }
  } catch {
    // a failed read: un-marked below
  }
  // CT7: the ids whose read failed (the failed batch and every one after it) are un-marked: the next pass asks again
  todo.slice(i).forEach((id) => filesAsked.delete(id));
  return found;
}
function useFeedRowFiles(rowIds: readonly string[], on: boolean): ReadonlyMap<string, readonly (string | null)[]> {
  const [snap, setSnap] = useState<ReadonlyMap<string, readonly (string | null)[]>>(() => new Map(rowFiles));
  const want = on ? [...new Set(rowIds.filter((id) => !filesAsked.has(id)))].sort().join(",") : "";
  useEffect(() => {
    if (want) void readRowFiles(want.split(",")).then((found) => found && setSnap(new Map(rowFiles)));
  }, [want]);
  return snap;
}

// ── the view, per screen (the current choice persists per screen) ──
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

/** a pinch steps the size once the fingers' span changes by this factor (and again from there) */
const PINCH_STEP = 1.25;

/** the Status toggles (a failed row never shows in the Feed — Finished · Running) */
const ALL_STATUSES: readonly FeedStatus[] = ["done", "running"];
/** the Type toggles (TY1) */
const ALL_KINDS: readonly FeedKind[] = ["image", "video"];
const NO_ROWS: ReadonlySet<string> = new Set();



/** The Feed's empty words. */
export const EMPTY_COPY = { none: "Nothing yet — runs from the agent and yours land here", filtered: "Nothing here" } as const;

/** CX1: where a bar picture copied from here says it came from */
const FEED_FROM = "All generations";

export default function FeedNext({ initialCharacter = null, trashReady = false }: { initialCharacter?: string | null; trashReady?: boolean } = {}) {
  const router = useRouter();
  // a run whose queued card showed (no row of it here) failed → ONE toast (a batch: one per batch); cancelled: none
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
  // the rows this page moved to Trash (out at once; the route answers, Realtime follows)
  const [gone, setGone] = useState<ReadonlySet<string>>(NO_ROWS);
  // "Open in the Feed" from a character page lands on /feed?character=<id>: that character is the picked filter (the page
  // reads the search param on the server and passes it in)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(initialCharacter ? [initialCharacter] : []));
  // UF1: the person picked under Made by (their id; null = everyone)
  const [maker, setMaker] = useState<string | null>(null);
  // what the older pages read under the filter (see the header) — and, FG1, the floor: nothing older than what those
  // reads reached without a gap is shown, so a row read out of order never lands in the middle
  const target = useMemo(() => olderTargetOf(picked, store.characters, [], maker), [picked, store.characters, maker]);
  const floorAt = store.floorOf(target)?.at ?? null;
  const floor = floorAt ? Date.parse(floorAt) : null;
  const jobs = useMemo(() => feedJobsOf(store.jobs, gone, floor !== null && Number.isFinite(floor) ? floor : null), [store.jobs, gone, floor]);
  // the runs that draw a queued card (no row of theirs among the rows)
  const queued = useMemo(() => shownQueued(store.queued, jobs), [store.queued, jobs]);
  const queuedParents = useMemo(() => queuedParentsOf(store.queued), [store.queued]);
  const runs = useFeedRuns(jobs);
  // OC3: a Clean outfit's tries — the one the system kept, and the other (row id → tag)
  const keptTags = useCleanKept(jobs, runs);
  // who started each output — team mode only (the people the seed names; the rows no run stands for read once)
  const team = useTeam();
  const people = useMemo(() => peopleNames(team.people), [team.people]);
  const rowsBy = useFeedRowStarters(jobs, team.mode);
  // UF1: who made an output (its By tag's person) — Made by's match
  const whoMade = useCallback((it: FeedItem) => starterOf(it, runs, rowsBy)?.by ?? null, [runs, rowsBy]);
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
  const [statuses, setStatuses] = useState<ReadonlySet<FeedStatus>>(() => new Set());
  const [kinds, setKinds] = useState<ReadonlySet<FeedKind>>(() => new Set());
  const [openKey, setOpenKey] = useState<string | null>(null);

  // FT1: in team mode a finished tile wears who made it and when (the By row's name and day — Saved's tag)
  const all = useMemo(() => {
    const items = feedItemsOf(jobs, runs, characters, queued, queuedParents);
    if (!team.mode) return items;
    return withByTags(items, (it) => {
      const s = starterOf(it, runs, rowsBy);
      return s ? byTagOf(saverName(team.mode, s.by, people), s.at) : null;
    });
  }, [jobs, runs, characters, queued, queuedParents, team.mode, rowsBy, people]);
  // the picked set as filterItems matches it (a character id from the link → her name)
  const pickedNames = useMemo(() => pickedNamesOf(picked, characters), [picked, characters]);
  const shown = useMemo(() => filterItems(all, pickedNames, statuses, kinds, maker, whoMade), [all, pickedNames, statuses, kinds, maker, whoMade]);
  // OG1: By original draws its own view (the originals, then one's outputs); the grid's sections stay as Everything
  const byOriginal = order === "original";
  // KS1: Back to All generations lands where it was left (its order is the page's own: each keeps its place)
  const placeRef = useScrollPlace(`feed:${order}`);
  const sections = useMemo(() => sectionsOf(shown, byOriginal ? "all" : order, now), [shown, order, byOriginal, now]);
  // the lightbox walks the page: its order and filters, the finished outputs only
  // OC3: a Clean outfit's try carries its Kept / Not kept as an Info row after Run (the tile's words, its hover text)
  const walk = useMemo(() => {
    const done = sections.flatMap((s) => s.items).filter((it) => it.status === "done" && it.url);
    const items = lightboxItemsOf(done, all, team.mode ? byOf : undefined);
    if (!keptTags.size) return items;
    const tagOf = new Map(done.map((it) => [it.key, keptTags.get(rowIdOf(it))] as const));
    return items.map((x) => {
      const k = tagOf.get(x.key);
      if (!k) return x;
      const at = x.info.findIndex((r) => r.label === "Run") + 1;
      const row = { label: "Clean outfit", value: KEPT_TAG_COPY[k].label, title: KEPT_TAG_COPY[k].tip };
      return { ...x, info: [...x.info.slice(0, at), row, ...x.info.slice(at)] };
    });
  }, [sections, all, team.mode, byOf, keptTags]);
  const filterChars = useMemo(() => filterCharactersOf(all, characters), [all, characters]);
  // UF1: Made by's rows — Saved's and the Library's list (none outside team mode: no group)
  const filterPeople = useMemo(() => peopleRowsOf(team), [team]);
  // the latest items for the tiles' stable handlers (see the header) — set before the browser paints
  const allRef = useRef(all);
  useLayoutEffect(() => {
    allRef.current = all;
  }, [all]);
  const itemOf = useCallback((key: string) => allRef.current.find((x) => x.key === key), []);
  // OP8 (D1): the lists read rows lite (jobs.ts LITE_ROW_COLUMNS); the Lightbox's Made from and Info need the whole row,
  // so the open output's row and its neighbours (the next steps) are read whole by id when it opens or steps
  const wholeRows = store.whole;
  useEffect(() => {
    if (!openKey) return;
    const at = walk.findIndex((x) => x.key === openKey);
    if (at < 0) return;
    const ids = walk
      .slice(Math.max(0, at - 2), at + 3)
      .map((x) => itemOf(x.key)?.job)
      .flatMap((j) => (j?.dbId && isLiteParams(j.params) ? [j.dbId] : []));
    if (ids.length) void wholeRows(ids);
  }, [openKey, walk, itemOf, wholeRows]);

  // SV1: the saved marks of the finished rows here, named by the Saved tree (see the header)
  // SV3b: read fresh on mount (a folder made or renamed elsewhere shows without a reload — freshSavedTree de-duplicates)
  const tree = useSavedTree({ fresh: true });
  const markRows = useMemo(() => all.filter(selectableItem).map(rowIdOf), [all]);
  // F2: the marks the document's early first screen read paint first (useSavedMarks' own read replaces them)
  const { marks, refresh: refreshMarks, add: addMark } = useSavedMarks(markRows, store.firstMarks);
  // folders this page just saved into → their paths (until the tree's re-read names them)
  const [fresh, setFresh] = useState<ReadonlyMap<string, string>>(() => new Map());
  const savedIn = useMemo(() => savedInOf(marks, tree.folders, fresh), [marks, tree.folders, fresh]);
  // CT2b: Send to Content Tracker — the finished outputs only (no queued / running / failed card); nothing of it off the
  // agency gate (its one read is shared with useCtTiles'). A target = the file's place in the row's image_urls.
  const ctGate = useCtGate();
  const rowFilesNow = useFeedRowFiles(markRows, ctGate.connected);
  const ctFilesOf = useCallback((id: string) => rowFilesNow.get(id) ?? null, [rowFilesNow]);
  const ctTiles = useMemo(() => all.filter(selectableItem), [all]);
  const ctJobs = useMemo(() => new Map(ctTiles.map((it) => [rowIdOf(it), it.job])), [ctTiles]);
  const ctCharOf = useCallback(
    (id: string) => {
      const job = ctJobs.get(id);
      const c = job ? rowCharacterOf({ character_id: job.characterId ?? null, params: job.params ?? null }) : null;
      const her = c ? characters.find((x) => x.id === c) : null;
      return her ? { id: her.id, name: her.name } : null;
    },
    [ctJobs, characters],
  );
  const ct = useCtTiles({ tiles: ctTiles, filesOf: ctFilesOf, characterOf: ctCharOf, characters });
  // the lightbox sends the file shown
  const ctLbAction = (x: { key: string }) => {
    const t = ct.targetOfTile(x.key);
    return t ? <CtSendButton state={ct.markOf([t])} busy={ct.busy} onSend={() => void ct.send([t])} /> : null;
  };
  /** rows just saved into `folder` — marked at once, then read again */
  const savedNow = useCallback(
    (rows: readonly string[], folder: { id: string | null; path: string }) => {
      const id = folder.id;
      if (id) {
        setFresh((f) => (f.get(id) === folder.path ? f : new Map(f).set(id, folder.path)));
        addMark(rows, id);
      }
      refreshMarks(rows);
    },
    [addMark, refreshMarks],
  );
  // the quick Save's start folder reads these (the handler stays stable)
  const tops = useMemo(() => tree.folders ?? [], [tree.folders]);
  const homeCtx = useRef({ characters, tops });
  useLayoutEffect(() => {
    homeCtx.current = { characters, tops };
  }, [characters, tops]);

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

  // ── Select mode (see the header): the selected ROWS; null or empty = off (the empty set leaves the mode) ──
  const [sel, setSel] = useState<ReadonlySet<string> | null>(null);
  const selOn = selectModeOn(sel);
  const set = useMemo(() => feedSelOf(sel ?? NO_ROWS, all, shown), [sel, all, shown]);
  const [moving, setMoving] = useState(false);
  // Download {n} — the set's rows as a zip of the originals (one file: directly); Select mode stays on
  const dl = useDownloadSet("rows", "All generations");
  const downloadSet = () => void dl.download(set.rows);
  // the mode's way out — Done (the row's right end / the phone's page bar), Esc, Clear on the desktop
  const endSelect = useCallback(() => setSel(null), []);
  const onToggle = useCallback((key: string) => {
    const it = itemOf(key);
    if (it) setSel((s) => (s ? toggleRow(s, it) : s));
  }, [itemOf]);
  // a hold on a finished output — Select mode on, its row picked (false: nothing taken, the release clicks)
  const onHold = useCallback((key: string) => {
    const it = itemOf(key);
    if (!it || !selectableItem(it)) return false;
    setOpenKey(null);
    setFilterOpen(false);
    setSel(toggleRow(NO_ROWS, it));
  }, [itemOf]);
  // a paint over an output — its row set in or out (the mode is on: the paint's first output went through the hold's own
  // action; a paint that empties the set ends it)
  const onPaint = useCallback((key: string, value: boolean) => {
    const it = itemOf(key);
    if (it) setSel((s) => (s ? setRow(s, it, value) : s));
  }, [itemOf]);
  const selectAll = () => setSel((s) => (s ? selectAllRows(s, shown) : s));
  // CP1: Compare — the selected outputs the page shows, side by side in the Lightbox (Select mode stays on)
  const [comparing, setComparing] = useState(false);
  if (comparing && !selOn) setComparing(false);
  const compareItems = useMemo(() => {
    if (!sel) return [];
    const rowOf = new Map(all.map((it) => [it.key, rowIdOf(it)] as const));
    return walk.filter((x) => sel.has(rowOf.get(x.key) ?? ""));
  }, [sel, walk, all]);
  // Compare keeps its own current item, so the open-time whole read never sees it: read every compared lite row whole
  // (40 a call); this runs again as rows land, until none is lite — a read that brings nothing changes no state
  useEffect(() => {
    if (!comparing) return;
    const ids = compareItems
      .map((x) => itemOf(x.key)?.job)
      .flatMap((j) => (j?.dbId && isLiteParams(j.params) ? [j.dbId] : []));
    if (ids.length) void wholeRows(ids);
  }, [comparing, compareItems, itemOf, wholeRows]);
  // CX1: the right-click menu's Copy / Put in the bar in Select mode — the selected outputs, in the page's order
  const lbContent: LbContent = {
    picked: () =>
      selOn
        ? compareItems.flatMap((x) => {
            const bar = picBarOf(x.url, x.video ? "video" : "image", x.name, FEED_FROM);
            return bar ? [{ bar, still: x.video ? (x.poster ?? posterUrlOf(x.url)) : (x.light ?? x.url), label: x.name }] : [];
          })
        : null,
  };
  // Clear empties the set — and the empty set leaves the mode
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
  // Save to… — the set's finished rows into a folder (the picker; Select mode stays on)
  const [saveAt, setSaveAt] = useState<DOMRect | null | undefined>(undefined);
  const saveRows = useMemo(() => {
    const done = new Set(all.filter((it) => selectableItem(it)).map(rowIdOf));
    return { rows: set.rows.filter((r) => done.has(r)), left: set.rows.filter((r) => !done.has(r)).length };
  }, [all, set.rows]);
  // SG2: a save into each model's folder marks every tile with its own; what stayed out is not marked
  const onSetSaved = (d: PickerDone) => {
    setSaveAt(undefined);
    const id = d.folder.id;
    if (d.split) d.split.forEach((g) => savedNow(g.ids, g.folder));
    else savedNow(saveRows.rows, d.folder);
    const left = saveRows.left ? leftOutWords(saveRows.left) : "";
    const detail = [splitDetailOf(d), left].filter(Boolean).join(" · ");
    toast({
      kind: "ok",
      title: d.split ? SAVED_COPY.savedN(d.n, d.folder.path) : SAVED_COPY.savedN(set.n, d.folder.path),
      ...(detail ? { detail } : {}),
      ...(id || d.split ? { action: { label: SAVED_COPY.open, run: () => router.push(savedHref(id)) } } : {}),
    });
  };
  // the lightbox's Save to… (the rail's own line says where; a toast besides — nothing else moves)
  const lbSaved: LbSaved = {
    target: "output",
    onSaved: (ids, folder) => {
      savedNow(ids, folder);
      toast({ kind: "ok", title: SAVED_COPY.savedTo(folder.path) });
    },
    // SV3b (B8): an edit of a saved output is filed in its folder (LE1's rule — the Saved tab's already); none → not filed
    editFolderOf: (row) => savedFolderOf(row, marks, tree.folders, fresh),
  };
  // SV1: the quick Save — one output's row into a folder (the picker at the tile's button; Select mode not entered)
  const [quick, setQuick] = useState<{ row: string; at: DOMRect; home: string } | null>(null);
  const onQuickSave = useCallback((key: string, at: DOMRect) => {
    const it = itemOf(key);
    if (!it || !selectableItem(it)) return;
    setFilterOpen(false);
    const row = rowIdOf(it);
    setQuick({ row, at, home: quickSaveHomeOf(it.job, homeCtx.current.characters, homeCtx.current.tops) });
    // SL6 (2026-12-17): then the server's start — the folder of hers holding the reel it was made from, else the one last
    // saved into (the Studio's Save rule, store.homeInside); her Generations stays when it can't say
    if (it.url)
      findSavedOutputs([it.url])
        .then((f) => f.home && setQuick((q) => (q && q.row === row ? { ...q, home: f.home } : q)))
        .catch(() => {});
  }, [itemOf]);
  // UN1 (2026-12-17): a saved tile's one-click Unsave — its row out of every folder (the tag goes at once; Undo in the
  // toast)
  const onUnsave = useCallback((key: string) => {
    const it = itemOf(key);
    if (!it || !selectableItem(it)) return;
    void unsaveNow({ outputs: [rowIdOf(it)] });
  }, [itemOf]);
  const onQuickSaved = (d: { folder: { id: string | null; path: string } }) => {
    const row = quick?.row;
    setQuick(null);
    if (row) savedNow([row], d.folder);
    const id = d.folder.id;
    toast({ kind: "ok", title: SAVED_COPY.savedTo(d.folder.path), ...(id ? { action: { label: SAVED_COPY.open, run: () => router.push(savedHref(id)) } } : {}) });
  };
  const move = async () => {
    const rows = set.rows;
    if (!rows.length || moving) return;
    // without the Trash migration: nothing is asked of the route — the soft failure in words, the selection kept
    if (!trashReady) {
      toast({ kind: "err", title: TRASH_COPY.notMoved, detail: TRASH_ERR.missing });
      return;
    }
    setMoving(true);
    try {
      await moveToTrash(rows);
      setGone((g) => new Set([...g, ...rows]));
      store.dropRows(rows);
      // the set left the Feed: the empty set leaves the mode
      setSel(null);
      // the shell's Undo toast (components/trash/UndoHost) — Undo puts these outputs back
      offerUndo({ trash: rows.map(feedEntryId) });
    } catch (e) {
      // without the Trash migration: "The Trash migration is not applied yet — nothing was moved." (the route's 503 words)
      toast({ kind: "err", title: TRASH_COPY.notMoved, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setMoving(false);
    }
  };
  useHideTabBar(phone && selOn);

  // the Filter's popover sits above the corner control (the control's rect when it opens; the phone: the sheet)
  const [filterAt, setFilterAt] = useState<{ right: number; top: number } | null>(null);
  const toggleFilter = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.closest(".vt")?.getBoundingClientRect();
    setFilterAt(r ? { right: r.right, top: r.top } : null);
    setFilterOpen((o) => !o);
  };
  // the floating control — Filter · | · shape · − · + · | · sound (the phone: Filter · | · Rows/Squares · | · sound)
  const fCount = feedFilterCount(order, pickedNames, statuses, kinds, maker);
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
  // the phone: a two-finger pinch on the grid steps the size (− / + are not on the phone)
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
  // CT2b: the selected outputs → Send to Content Tracker (each row = every file it shows; off with no output picked)
  const ctSet = ct.connected && sel ? ct.targetsOfRows(sel) : [];
  const ctTool = (ph: boolean) =>
    ct.connected && set.n > 0 ? <CtSendButton variant="tool" phone={ph} state={ct.markOf(ctSet)} busy={ct.busy} disabled={!ctSet.length} onSend={() => void ct.send(ctSet)} /> : null;

  // the older pages under the filter (see the header) — the sentinel after the last section
  const runningOnly = statuses.size === 1 && statuses.has("running");
  const olderState = store.olderOf(target);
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
                {/* CT5: Save to… · Send to Content Tracker · Compare · Download │ Move to Trash (destructive, last) */}
                <SetSaveButton n={saveRows.rows.length} onClick={(r) => setSaveAt(r)} />
                {ctTool(false)}
                <SetCompareButton n={compareItems.length} onClick={() => setComparing(true)} />
                <SetDownloadButton n={set.n} busy={dl.busy} onClick={downloadSet} />
                <button type="button" className="tr-copyset" aria-disabled={verbOff} title={TRASH_COPY.moveTip} onClick={verbOff ? undefined : () => void move()} data-move-trash {...tipAttrs({ name: TRASH_COPY.move(set.n), say: TOOL_HINTS.moveTrash })}>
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
              <button type="button" className="tr-select fd-done" title={FILTER_COPY.doneTip} onClick={endSelect} data-select-done {...tipAttrs({ name: FILTER_COPY.done, say: TOOL_HINTS.done })}>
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
      <div className="fd-scroll" data-flush="1" ref={placeRef} {...pinchHandlers}>
        {byOriginal ? (
          <OriginalsView shape={shape} size={size} phone={phone} />
        ) : shown.length === 0 ? (
          <div className="fd-empty">{all.length === 0 ? EMPTY_COPY.none : EMPTY_COPY.filtered}</div>
        ) : (
          <FeedGrid sections={sections} shape={shape} size={size} phone={phone} openKey={openKey} onOpen={open} select={selOn} selectedRows={sel ?? NO_ROWS} onToggle={onToggle} onHold={onHold} onPaint={onPaint} savedIn={savedIn} onQuickSave={onQuickSave} onUnsave={onUnsave} ctMarks={ct.connected ? ct.marks : undefined} keptTags={keptTags} />
        )}
        {all.length > 0 && !byOriginal && (
          <div className="fd-more" data-testid="feed-more" ref={sentinel}>
            {olderState === "loading" && !runningOnly ? ACT_COPY.loadingOlder : null}
          </div>
        )}
      </div>
      {selOn && phone && (
        <div className="tr-root">
          <PhoneSelBarFrame n={set.n} onClear={clearSel}>
            <PhoneSetSaveButton n={saveRows.rows.length} onClick={() => setSaveAt(null)} />
            {ctTool(true)}
            <PhoneSetCompareButton n={compareItems.length} onClick={() => setComparing(true)} />
            <PhoneSetDownloadButton n={set.n} busy={dl.busy} label={TRASH_COPY.download(set.n)} onClick={downloadSet} />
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
            kinds={kinds}
            onOrder={setOrder}
            onKind={(k) => setKinds((p) => phoneToggle(p, k, ALL_KINDS))}
            onCharacter={(name) => setPicked((p) => phoneToggle(pickedNamesOf(p, characters), name.toLowerCase(), filterChars.map((c) => c.name.toLowerCase())))}
            people={filterPeople}
            maker={maker}
            onMaker={setMaker}
            onStatus={(s) => setStatuses((p) => phoneToggle(p, s, ALL_STATUSES))}
            onClose={() => setFilterOpen(false)}
          />
        ) : (
          <FeedFilter
            order={order}
            characters={filterChars}
            picked={pickedNames}
            statuses={statuses}
            kinds={kinds}
            onOrder={setOrder}
            onKind={(k) => setKinds((p) => toggled(p, k))}
            onCharacter={(name) => setPicked((p) => toggled(pickedNamesOf(p, characters), name.toLowerCase()))}
            people={filterPeople}
            maker={maker}
            onMaker={setMaker}
            onStatus={(s) => setStatuses((p) => toggled(p, s))}
            onClose={() => setFilterOpen(false)}
            anchor={filterAt}
          />
        ))}
      {selOn && saveAt !== undefined && saveRows.rows.length > 0 && (
        <SavePicker mode={{ kind: "save", ids: [], characterId: null, outputs: saveRows.rows }} anchor={saveAt} phone={phone} onClose={() => setSaveAt(undefined)} onDone={onSetSaved} />
      )}
      {quick && !selOn && (
        <SavePicker mode={{ kind: "save", ids: [], characterId: null, outputs: [quick.row], home: quick.home }} anchor={quick.at} phone={phone} onClose={() => setQuick(null)} onDone={onQuickSaved} />
      )}
      <Lightbox items={walk} openKey={selOn ? null : openKey} onOpen={setOpenKey} saved={lbSaved} actions={ct.connected ? ctLbAction : undefined} content={lbContent} />
      {ct.ui}
      {!phone && <HoverTips />}
      {comparing && selOn && compareItems.length > 0 && <CompareLightbox items={compareItems} onClose={() => setComparing(false)} saved={lbSaved} />}
    </div>
  );
}
