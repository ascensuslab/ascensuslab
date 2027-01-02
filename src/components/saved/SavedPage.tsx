"use client";

// The Saved tab (docs/SAVED.md), built on Trending's patterns: the bands, the reels grid, the lightbox, Select mode.
// Desktop: the page never scrolls — the grid and the folder pane (SavedTree) scroll inside. The grid is TrendingReels
// plus the Saved rows in the lightbox (In: · Move to… · Remove from folder). SD1 (2026-12-14): a tile — reel, picture or
// output — dragged onto a folder row moves there (All saved: is saved there too); a selected one carries the whole
// selection, both kinds (useHold.ts dragAction decides drag or paint; savedView dropPlanOf what a drop does; the write,
// the guard's question and the toasts = the set bar's Move to…).
// The URL: /saved?folder=<id>&type=&character=&sort=&q= (a filter rewrites it in place; a folder pushes).
// FL1 (2026-12-14): the row's Filters button (ui/filters/Filters.tsx) — Person, Outputs, Content Tracker, Remade, Saved; the
// rules are model.ts entryPasses / outputPasses / ctPasses, what they ask is already on the page (the saves' saver, the
// runs' starter, the tiles' Content Tracker marks, the done marks), but for Remade's output counts: one POST
// /api/originals for the list while that filter is on. An item not answered yet is left out and counted ("3 not checked yet").
// The tables missing → "Saved is being set up". `Trash` last in the pane → /saved?folder=trash (TrashView).
// Select mode: a reel's hover box, a 450 ms hold (useHold) or an 8 px paint enters it; the empty set leaves it.
// A folder lists its reels, then its OUTPUTS (the user's own generations saved there) as a second block in the Feed's
// grid. ONE Select mode over both blocks (`picks` the reels, `outSel` the output rows). The outputs open in a second
// Lightbox; one `openKey` decides (a reel's key is its trending id, an output's `<uuid>#n`).
// An entry may be ONE PICTURE of a post (SavedEntry.slide). Every entry is a row whose `item.id` is the ENTRY's id
// (`EntryRow` — a picture: `<id>#<n>`, 1-based), so the picks, the set bar, Move to… / Remove, Download and the drag all
// carry it as is. A picture's lightbox item is keyed "pic:<id>#<n>" so the post's walk and its picture never share a key.
// Team mode (≥ 2 people on the account): an opened item says who saved it — never the tile.
// The set bar's `Do in the Studio` opens the Studio panel: a reel goes to Wan 3.0, a picture to Image, a whole post to
// Carousel, an output nowhere.
// The list comes in PAGES of LIST_PAGE (60): the next page loads when a 1 px sentinel nears view (800 px ahead; one read
// at a time; a page joins only where the loaded ones end — appendSavedPage). A filter, a sort or Select all needs every
// entry: the rest loads first (pages of LIST_MAX). A write's re-read keeps the loaded window (up to LIST_MAX) so the grid
// does not shrink under the reader.
// SL2 (2026-12-16 — the owner: "the saved in studio must be exactly the same as the saved there"): the page is also the
// Studio's right side, source Saved (`SavedView` with `embed` — studio/play/source/saved/SavedSource.tsx), as the
// Trending Hub is its Trending (ST1): the same folders, cards, row, filters, sort, lightbox and Select mode; the query
// lives with the Studio's view instead of the URL; each tile's media drags into the bar (+ on the phone); no floating
// view tools, no drag onto a folder, no "Do in the Studio" (you are in it) — Put N in the bar instead.
// SV1 (2026-12-14): Sort also ranks as the Trending Hub does (model isRankSort). SV3: the server makes that order
// (useSavedRank) and the next pages are read by its ids; the grid shows its skeleton until the order is in, and a write's
// re-read brings the whole loaded window back before it shows.
// RV1 (2027-01-02 — the owner: "filter by recent action or like recently saved in saved"): Recently saved (the row's own
// button, `sort=recent`) = everything saved here in one list, newest first, day by day, in a folder with everything inside
// it: no folder cards, no shelves. A day's reels and outputs keep their own tiles, the kind saved last first (savedView
// recentDaysOf); while pages are missing nothing older than what is complete shows (recentFloorOf).
// SU1 (2026-12-17 — the owner: "upload content directly to saved locally … as easy as drag and drop", "also multiple
// content", "it should look nice and be fast"): files from the computer dropped anywhere on the page go into the open
// folder — or onto a folder card / a pane folder, into that one; where no folder is open the picker asks where. The
// title row's Upload button opens the chooser. useSavedUpload.tsx (the drop, the chip), savedUpload.ts (the runner;
// the progress is a row of the running-jobs tray). Not in the Studio's embed (its bar takes files).

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Lightbox, { type LbItem } from "@/components/lightbox/Lightbox";
import CompareLightbox, { type CompareKind } from "@/components/lightbox/CompareLightbox";
import type { LbContent } from "@/components/contentMenu/registry";
import { barOfEntry, barOfItem, barOfOutput } from "@/components/studio/play/source/trending/model";
import { UNDO_MS, toast } from "@/components/ui/feedback";
import { dragStackOf, showDragStack } from "@/components/ui/dragGhost";
import { tileStillOf } from "@/lib/tileStill";
import { posterUrlOf } from "@/lib/poster";
import { downloadUrl } from "@/lib/download";
import { useIsPhone } from "@/lib/useIsPhone";
import { FilterTool, ShapeZoomTools, SoundTool, ViewToolsView, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import Sheet from "@/components/shell/Sheet";
import type { TrendingCopiedFile } from "@/lib/trending/types";
import { clearInputs } from "@/components/trending/copy/useCopyData";
import { ActionSetBar, PhoneActionBar, PhoneSelSummary, ToolsSaved } from "@/components/trending/TrendingSelect";
import { countWordsOf, setShapeOf } from "@/components/trending/panel/panelModel";
import TrendingReels, { type GridRow } from "@/components/trending/TrendingReels";
import { Chips, Count, Drop, FilterSheetFrame, MenuRow, Seg, SheetGroup } from "@/components/trending/TrendingFilter";
import { useDoneMarksRead, useOurCharacters } from "@/components/trending/useTrendingContext";
import { useProfiles } from "@/components/trending/TrendingProfiles";
import { TR_COLS, TR_COLS_DEFAULT, entryOfLbKey, lbItemsOfEntry, lbKeyOfEntry, reelRowsOf, selectAllOf, selectable, setBarOf, setIdsText, setPickOf, savedAddedTagOf, savedTagOf, isDoneFor, tileFlagOf, tileOf, toggleOf, withOfmTile, type OurCharacter, type ReelRow } from "@/components/trending/trendingModel";
import { selectModeOn } from "@/lib/ui/useHold";
import { useScrollPlace } from "@/lib/ui/useScrollPlace";
import { useSavedUpload } from "@/components/saved/useSavedUpload";
import { uploadToSaved } from "@/components/saved/savedUpload";
import { UploadGlyph } from "@/components/runTray/UploadRow";
import { COUNT_AS_COPY, UPLOAD_COPY, isUploadRow, outputClassOf, uploadClassOf, type UploadClass } from "@/lib/saved/upload";
import { type SaveRef, LIST_MAX, LIST_PAGE, MORE_NONE, SAVED_COPY, SORTS, appendSavedPage, ctPasses, entryIdOf, entryMedia, entryPasses, filterEntries, findNode, isRankSort, keepPassing, moreCount, outputPasses, popoverCount, readSavedUrl, savedSearch, signedSaveOf, sortEntries, usableMore, windowedList, type OutputKind, type SavedEntry, type SavedEntryFile, type SavedFrom, type SavedMore, type SavedMoreCtx, type SavedSort, type SavedUrl } from "@/lib/saved/model";
import { pinnedOf } from "@/lib/saved/pinned";
import { noteOfSaves, noteSaveOf } from "@/lib/saved/note";
import { NoteEditor, toastNoted, type LbNote } from "@/components/saved/SavedNote";
import { SAVED_DROP_COPY, SAVED_OPEN_KEY, SV_AUDIT_COPY, ancestorsOf, countTextOf, dragDataOf, dragItemsOf, dropPlanOf, herOfFolder, moveDetailOf, moveGroupsOf, outSavesOf, pageUrlOf, readDragData, recentDaysOf, recentFloorOf, remadeOf, runsOfEntry, saveCharacterOf, selectAllMissingOf, sinceFloor, withFromOf, type DragItems, type OutTile, type RecentItem } from "@/components/saved/savedView";
import FolderCards from "@/components/saved/FolderCards";
import { unionOf } from "@/components/saved/savedRank";
import { useSavedRank } from "@/components/saved/useSavedRank";
import SavedWait from "@/components/saved/SavedWait";
import { SAVED_SORT_TIP, SAVED_SORT_WORD } from "@/components/saved/savedSort";
import SavedTree, { DRAG_TYPE } from "@/components/saved/SavedTree";
import { savedOutputTiles } from "@/components/saved/savedOutputs";
import SavePicker, { Glyph, type PickerMode } from "@/components/saved/SavePicker";
import SaveGuardDialog from "@/components/saved/SaveGuardDialog";
import { readGuardFacts } from "@/components/saved/useSaveGuard";
import { SAVE_GUARD_COPY, moveGuardItems, saveGuardOf, type SaveGuard } from "@/lib/saved/saveGuard";
import type { LbSaved } from "@/components/saved/SaveRows";
import { useTrashView } from "@/components/saved/TrashView";
import { useDownloadSet } from "@/components/feed/useDownloadSet";
import { TRASH_COPY } from "@/lib/saved/trashModel";
import FeedGrid from "@/components/feed/FeedGrid";
import { originalUsesRead, useOriginalUses } from "@/components/originals/useOriginalUses";
import { useOutputCounts } from "@/components/originals/outputCounts";
import { UsesBadge, useOriginalBox } from "@/components/originals/OriginalBox";
import { runsFor } from "@/lib/originals";
import { ChipFilter, DateFilter, FiltersButton, InlinePick, NothingMatches, PersonFilter, FILTERS_COPY } from "@/components/ui/filters/Filters";
import { useDayStart } from "@/components/ui/filters/useDayStart";
import { peopleRowsOf } from "@/lib/filters/people";
import { dayLabel, isOlderDay, longDay, lightboxItemsOf, makerOf, rowIdOf, withByTags, selectAllRows, selectableItem, setRow, toggleRow, withRunFrom, type FeedItem } from "@/components/feed/feedItems";
import { runUnread, useFeedRuns } from "@/components/feed/useFeedRuns";
import { saverName, saverRowOf, savedMetaOf, savedOnDate, whoRowOf } from "@/lib/team";
import SavedWhere, { type WhereRow } from "@/components/saved/SavedWhere";
import { readWhere, type WhereOf, type WhereSave } from "@/lib/saved/whereRead";
import { createClient } from "@/lib/supabase/client";
import type { TileTagValue } from "@/components/ui/TileTag";
import { useTeam } from "@/lib/useTeam";
import { filterOutputs, rowCharacterOf, sortOutputs, type SavedOutput } from "@/lib/saved/model";
import { useCtTiles } from "@/components/ctExport/useCtTiles";
import { CtSendButton } from "@/components/ctExport/CtMark";
import HoverTips from "@/components/ui/HoverTips";
import { removeSayOf } from "@/lib/toolHints";
import type { SetMore } from "@/components/trending/TrendingSelect";
import {
  createSavedFolder,
  deleteSavedFolder,
  emptySavedFolder,
  moveSavedGroups,
  countUploadsAs,
  onOutputsChanged,
  readSavedFirst,
  readSavedList,
  readSavedWindow,
  renameSavedFolder,
  saveOutputsToFolder,
  saveToFolder,
  undoSavedMove,
  unsaveItems,
  useSavedTree,
  type ListAnswer,
  type MoveGroup,
} from "@/components/saved/useSaved";
import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/videoEditor/retouch.css"; // the lightbox's video retouch (LE2)
import "@/components/trending/trending.css";
import "@/components/trending/panel/panel.css";
import "@/components/library/library.css";
import "@/components/ui/dragGhost.css"; // SD1: the stack under the cursor of a drag of several items
import "@/components/ui/filters/filters.css"; // FL1: the Filters button and its sections
import "@/components/saved/saved.css";
import { SWAP_DO, swapHandoffHref } from "@/lib/characterSwap/video";

// Trending's grid preferences (one grid, one choice): the shape, the size (the sound is the app's — volume.ts)
const SHAPE_KEY = "rs.trending.shape";
const COLS_KEY = "rs.trending.cols";
const keep = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // not kept (a private window)
  }
};
type Prefs = { shape: "rows" | "square"; zoom: number };
const NONE: ReadonlySet<string> = new Set();
// the outputs' grid starts with no row picked
const NO_ROWS: ReadonlySet<string> = new Set();
/** the outputs' FeedGrid size (0–4) from the reels' columns (TR_COLS 9 · 8 · 7 · 6 · 5 · 4): the default 6 → the
 *  Feed's default 2 */
const outSizeOf = (zoom: number) => Math.max(0, Math.min(4, zoom - 1));

// SL1: Kind asks reels and outputs alike; From picks one kind (the retired Type's Reels / Carousels / Outputs)
const KIND_OPTS = SAVED_COPY.kindOpts.map(([key, label]) => ({ key, label }));
const FROM_OPTS = SAVED_COPY.fromOpts.map(([key, label]) => ({ key, label }));

/** `tick` = the re-read count it was read at */
type ListState = { key: string; tick: number; data: ListAnswer | null; error: string | null; setup: boolean };
const NO_LIST: ListState = { key: "", tick: -1, data: null, error: null, setup: false };
const entriesOf = (d: ListAnswer | null | undefined) => d?.entries;
const outputsOf = (d: ListAnswer | null | undefined) => d?.outputs;
const outputIdOf = (o: SavedOutput) => o.row.id;
/** one Saved entry as a row — `item.id` = the ENTRY's id (a picture `<id>#<n>`; every set verb and route takes it),
 *  `post` = the post's / reel's own id, `slide` = the picture (0-based; null = the whole post / a reel), `file` = a
 *  picture's own stored file (SV2b — entryMedia shows it first; null = read by position, as before) */
type EntryRow = ReelRow & { post: string; slide: number | null; file: SavedEntryFile | null };
/** RV1: an item of Recently saved — an output's tile, or a reel / post / picture (its entry's id) */
type RecentTile = RecentItem & ({ out: FeedItem; reel?: undefined } | { reel: string; out?: undefined });
/** what Saved's Select takes — a reel with its video (Trending's rule), a whole post, a picture saved by itself (each
 *  with its file); the Studio panel sends the reels to Wan 3.0, a picture to Image, a post to Carousel */
const savedPick = (r: ReelRow): boolean => {
  const { slide = null, file = null } = r as Partial<EntryRow>;
  if (slide !== null) return !!entryMedia({ item: r.item, slide, file })?.url;
  return selectable(r) || (r.item.type === "carousel" && r.item.media.some((m) => !!m.url));
};

/** SD1: the picture an output's tile shows at rest (a video's still, never the mp4) */
const stillOfOut = (it: FeedItem | undefined): string | null => (it?.url ? tileStillOf({ kind: it.video ? "video" : "image", url: it.url }) : null);

/** SV4: an output tile as the set counts it (savedView.outSavesOf) */
const outTile = (it: FeedItem): OutTile => ({ key: it.key, row: rowIdOf(it), can: selectableItem(it) });

/** SL2: where the view's query lives — /saved's URL (the page) or the Studio's kept view (the embed); `replace` rewrites
 *  it in place (a filter), `push` goes to another folder (the page: a history entry) */
export type SavedNav = { qs: string; replace: (qs: string) => void; push: (qs: string) => void };
/** SL2: what the Studio adds when it hosts the view (see the header) */
export type SavedEmbed = {
  /** a reel's / picture's media, wrapped (a drag into the bar, +); `select`: Select mode is on — a drag paints then */
  wrapEntry: (e: SavedEntry, media: ReactNode, select: boolean) => ReactNode;
  /** an output's media, wrapped the same way */
  wrapOutput: (it: FeedItem, media: ReactNode, select: boolean) => ReactNode;
  /** the reels' lightbox: the host's action for the item on show */
  lbEntry?: (e: SavedEntry) => ReactNode;
  /** the outputs' lightbox: the host's action for the output on show */
  lbOutput?: (it: FeedItem) => ReactNode;
  /** Select mode: the picked reels and outputs, in the grid's order, into the host's bar */
  putAll?: (entries: readonly SavedEntry[], outputs: readonly FeedItem[]) => void;
  /** the character picked in the host (the Studio) — a tile she has outputs from says "Done by <her>" */
  character?: { id: string; name: string } | null;
};

/** /saved: the view on the page's URL — a filter rewrites it in place, a folder is pushed */
export default function SavedPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const qs = params.toString();
  // the tile previews' flag (`tile=ofm` / `tile=mix`) rides along every rewrite — it lives only in the URL
  const tileFlag = tileFlagOf(params);
  const nav = useMemo<SavedNav>(() => {
    const to = (q: string) => {
      const n = withOfmTile(q, tileFlag);
      return `${pathname}${n ? `?${n}` : ""}`;
    };
    return { qs, replace: (q) => window.history.replaceState(null, "", to(q)), push: (q) => router.push(to(q), { scroll: false }) };
  }, [qs, tileFlag, pathname, router]);
  return <SavedView nav={nav} />;
}

/** the page's shell, on /saved only (SL2: the Studio has its own): the floating control, the tab bar hidden while Select's
 *  action bar is up */
function SavedShell({ tools, hideTabBar }: { tools: ReactNode; hideTabBar: boolean }) {
  useViewTools(tools);
  useHideTabBar(hideTabBar);
  return null;
}

/** the Saved view — the page's (`nav` = its URL) or the Studio's (`embed`) */
export function SavedView({ nav, embed }: { nav: SavedNav; embed?: SavedEmbed }) {
  const router = useRouter();
  const qs = nav.qs;
  const phone = useIsPhone();
  // SL1: an old address's Type becomes Kind + From, its Character filters nothing (pageUrlOf)
  const url = useMemo(() => pageUrlOf(readSavedUrl(new URLSearchParams(qs))), [qs]);
  const tileFlag = tileFlagOf(new URLSearchParams(qs));
  // the tile previews' "1 day ago" clock (read once — the page keeps no ticking clock)
  const [now] = useState(() => Date.now());

  const [prefs, setPrefs] = useState<Prefs>({ shape: "rows", zoom: TR_COLS_DEFAULT });
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const z = Number(localStorage.getItem(COLS_KEY) ?? NaN);
        setPrefs({
          shape: localStorage.getItem(SHAPE_KEY) === "square" ? "square" : "rows",
          zoom: Number.isInteger(z) && z >= 0 && z < TR_COLS.length ? z : TR_COLS_DEFAULT,
        });
        const o = JSON.parse(localStorage.getItem(SAVED_OPEN_KEY) ?? "[]") as unknown;
        if (Array.isArray(o)) setOpen(new Set(o.filter((x): x is string => typeof x === "string")));
      } catch {
        // the defaults
      }
    });
  }, []);
  const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K], store: [string, string]) => {
    setPrefs((p) => ({ ...p, [k]: v }));
    keep(store[0], store[1]);
  };

  // ── Saved › Trash ──
  const trashView = !!url.trash;
  const trash = useTrashView({ on: trashView, phone, shape: prefs.shape });

  // ── the data ──
  // SV1 audit: the folder list read again as the page opens (a folder made elsewhere — a team member, the agent, a new
  // character — shows without a reload)
  const tree = useSavedTree({ fresh: true });
  const folders = useMemo(() => tree.folders ?? [], [tree.folders]);
  const node = findNode(folders, url.folder);
  // the search box's text (typed ahead of the address)
  const [qDraft, setQDraft] = useState<string | null>(null);
  const q = qDraft ?? url.q;
  // SL1: a folder shows its folders and what sits in it; a filter or a search looks through everything inside it
  const um = url.more;
  const narrowing = !!q.trim() || (!!um && !!(um.kind || um.from || um.ct || um.remade || um.when || um.who.length));
  // RV1: Recently saved does too
  const recent = url.sort === "recent";
  const flat = narrowing || recent;
  const sub = !!url.folder && flat;
  const listKey = `${url.folder ?? ""}|${sub ? 1 : 0}`;
  const [list, setList] = useState<ListState>(NO_LIST);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  // SV1 audit: outputs filed from anywhere (an edit saved from the lightbox, the Studio's Save, the Feed) — the list again
  useEffect(() => onOutputsChanged(() => reload()), [reload]);
  // what Trash restores shows on the way out: every list read before it is read again
  useEffect(() => {
    if (trashView) queueMicrotask(reload);
  }, [trashView, reload]);
  // the window loaded so far — a re-read (a write's reload) keeps it, up to LIST_MAX; a new folder starts at a page
  const loaded = useRef<{ key: string; tick: number; n: number }>({ key: "", tick: -1, n: 0 });
  useEffect(() => {
    loaded.current = { key: list.key, tick: list.tick, n: list.data ? list.data.offset + list.data.limit : 0 };
  }, [list]);
  // SV3: a Trending Hub sort = the server's own order and its pages (useSavedRank), unless the whole list is loaded
  // already: then it is ranked here, at once. The grid shows tiles only in their final order (`waiting` till then)
  const ranked = isRankSort(url.sort);
  const [pagesIn, setPagesIn] = useState(0);
  const onPage = useCallback(() => setPagesIn((n) => n + 1), []);
  /** a ranked answer that is the whole list serves every sort; another one leaves no list read before the last write */
  const onFresh = useCallback(
    (whole: ListAnswer | null) => setList((l) => (whole ? { key: listKey, tick, data: whole, error: null, setup: false } : l.tick === tick ? l : NO_LIST)),
    [listKey, tick],
  );
  const listWhole = list.key === listKey && !!list.data && !list.data.has_more;
  /** the grid's scroller; SV4: while it is at its top and nothing is opened or selected, an order read again may replace this one */
  const scroller = useRef<HTMLDivElement | null>(null);
  const busy = useRef(false);
  // (SL2: in the Studio the source pane scrolls — the view's own box grows with it)
  const embedded = !!embed;
  const scrollerEl = useCallback((): Element | null => (embedded ? (scroller.current?.closest(".src-pane") ?? null) : scroller.current), [embedded]);
  const still = useCallback(() => !busy.current && (scrollerEl()?.scrollTop ?? 0) < 2, [scrollerEl]);
  // KS1: each folder (and its sort, Trash) keeps its place — a folder gone back to (up a level, Back) lands where it was
  // left. In the Studio the source pane keeps it (CSW7)
  const placeRef = useScrollPlace(embedded ? null : `saved:${url.trash ? "trash" : (url.folder ?? "")}:${url.sort ?? ""}`);
  const scrollerRef = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      placeRef(el);
    },
    [placeRef],
  );
  const rank = useSavedRank({ url, recursive: sub, listKey, tick, off: trashView, listWhole, now, onFresh, onPage, still });
  const fromList = rank.source === "list";
  const rankedNow = useRef(ranked);
  useEffect(() => {
    rankedNow.current = ranked;
  }, [ranked]);
  useEffect(() => {
    if (trashView || !fromList) return; // Saved › Trash reads its own (TrashView); a ranked view too
    const was = loaded.current;
    if (was.key === listKey && was.tick === tick) return; // back from a ranked view: it is here
    let on = true;
    // (SV1: ranked here, the re-read brings back the whole list and what was just added: the order would jump otherwise)
    const keep = was.key !== listKey ? 0 : rankedNow.current ? Math.max(LIST_MAX, was.n + LIST_PAGE) : was.n;
    // SP-W5 16: the document's early first page when it is this read (useSaved readSavedFirst, lib/early/savedEarly.ts)
    readSavedFirst(url.folder, sub, { limit: Math.min(LIST_MAX, Math.max(LIST_PAGE, keep)) })
      .then((first) => (rankedNow.current ? readSavedWindow(first, url.folder, sub, keep) : first))
      .then((data) => on && setList({ key: listKey, tick, data, error: null, setup: false }))
      .catch((e: unknown) => {
        if (!on) return;
        const setup = !!(e as { setup?: boolean }).setup;
        setList((l) => ({ key: listKey, tick, data: l.key === listKey ? l.data : null, error: setup ? null : e instanceof Error ? e.message : String(e), setup }));
      });
    return () => {
      on = false;
    };
  }, [url.folder, sub, listKey, tick, trashView, fromList]);
  const data = !fromList ? rank.data : list.key === listKey ? list.data : null;
  const listError = fromList ? list.error : rank.error;
  const entries: SavedEntry[] | null = data?.entries ?? null;
  // who saved it — team mode only (useTeam().mode: ≥ 2 people): the tile's bookmark tag and the opened item's line; the
  // names = the seed's live people + the answer's `people` (removed ones too — what they saved stays signed)
  const team = useTeam();
  const answerPeople = (data as { people?: Record<string, string> } | null)?.people;
  const people = useMemo(() => ({ ...Object.fromEntries(team.people.map((p) => [p.id, p.name])), ...(answerPeople ?? {}) }), [team.people, answerPeople]);
  const saverOf = (s: { saved_by?: string | null } | undefined): string | null => saverName(team.mode, s?.saved_by, people);
  /** SL5: a tile's saved tag — who saved it and the day ("Saved" when no name is known: one person on the account, or a
   *  save made before saves were signed); the hover adds that a press shows where (SavedWhere) */
  const savedByTagOf = (s0: { saved_by?: string | null; saved_at?: string | null } | undefined): TileTagValue | null => {
    if (!s0) return null;
    const who = savedTagOf(saverOf(s0), s0.saved_at);
    const base = who ?? { name: SAVED_COPY.savedTag, date: savedOnDate(s0.saved_at), tip: SAVED_COPY.savedTag };
    return { ...base, tip: `${base.tip}\n${SAVED_COPY.whereTip}` };
  };
  // SL5: the popup of where a pressed tag's item is saved — the saves known (`read`: every folder's, else this view's)
  const [where, setWhere] = useState<{ saves: WhereSave[]; read: boolean } | null>(null);
  const whereAnchor = useRef<HTMLElement | null>(null);
  const whereAsk = useRef(0);
  const closeWhere = useCallback(() => {
    whereAsk.current++;
    setWhere(null);
  }, []);
  /** the lightbox's meta line: the folder line + " · Saved by Daniel · 4 Nov" (team mode; else the line as it was) */
  const metaOf = (sub: string | null, s: { saved_by?: string | null; saved_at?: string } | undefined): string | null => savedMetaOf(sub, saverOf(s), s?.saved_at);
  // more pages to read (either list) — SL6: the sentinel sits under everything
  const hasMore = !!data?.has_more;
  // SV3: nothing to show yet and a sort asked for it (also the way back to Saved newest from a ranked view)
  const waiting = !trashView && !data && !listError && (ranked || rank.seen.length > 0);
  // the folder's own outputs (none in Trash — the server leaves them out)
  const outputs: SavedOutput[] | null = useMemo(() => (data ? (data.outputs ?? []) : null), [data]);
  const setup = tree.setup || (fromList ? list.setup : rank.setup);
  // everything this folder's reads brought (the view on screen first): a pick stays known when the sort changes
  const known = useMemo(() => {
    const reads = [data, list.key === listKey && list.tick === tick ? list.data : null, ...rank.seen.filter((v) => v.tick === tick && v.key.startsWith(`${listKey}|`)).map((v) => v.data)];
    return { entries: unionOf(entryIdOf, ...reads.map(entriesOf)), outputs: unionOf(outputIdOf, ...reads.map(outputsOf)) };
  }, [data, list, listKey, tick, rank.seen]);

  // the folder's branch opens by itself (the URL's folder, or one picked in a sheet)
  const openSet: ReadonlySet<string> = useMemo(() => new Set([...open, ...ancestorsOf(folders, url.folder)]), [open, folders, url.folder]);
  const toggleOpen = (id: string) => {
    const n = new Set(openSet);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setOpen(n);
    keep(SAVED_OPEN_KEY, JSON.stringify([...n]));
  };

  const chars = useOurCharacters();
  const { marks, read: marksRead } = useDoneMarksRead();
  const prof = useProfiles(true);
  const charOf = useCallback((id: string | null): OurCharacter | null => (id ? (chars.find((c) => c.id === id) ?? null) : null), [chars]);
  // SL1: the character the view is about = the one whose folder is open (CF1) — the Done marks, the Studio's hand-off
  // (SL2: in the Studio, the Studio's character — its Done marks; the Studio hand-off is not offered there)
  const char = embed ? (embed.character ? (charOf(embed.character.id) ?? null) : null) : charOf(herOfFolder(folders, url.folder));

  // the posts / reels once each (a post and its picture share one)
  const items = useMemo(() => [...new Map(known.entries.map((e) => [e.item.id, e.item])).values()], [known]);
  // the entries by their id (`<id>` / `<id>#<n>`)
  const byId = useMemo(() => new Map(known.entries.map((e) => [entryIdOf(e), e])), [known]);
  // OG1: a save is a Trending item — its tile carries the use badge (a whole post counts any of its pictures); a click
  // opens the original and what was made from it
  const uses = useOriginalUses();
  const ogBox = useOriginalBox();
  const ogWrap = (id: string, media: ReactNode) => {
    const e = byId.get(id);
    if (!e) return media;
    const { n, runs } = runsOfEntry(uses, e);
    return (
      <div className="og-wrap">
        {embed ? embed.wrapEntry(e, media, selOn) : media}
        <UsesBadge runs={runs} onOpen={() => ogBox.open({ item: e.item, n, runs })} />
      </div>
    );
  };
  // one row per entry; a reel's For = the character it was saved for, else its own mapped one (Trending's rule)
  const rows: EntryRow[] = useMemo(() => {
    const base = new Map(reelRowsOf(items, chars, prof.profiles, marks).map((r) => [r.item.id, r]));
    return known.entries.flatMap((e) => {
      const r = base.get(e.item.id);
      if (!r) return [];
      const c = e.saves[0]?.character_id ?? null;
      const sc = c ? chars.find((x) => x.id === c) : null;
      const id = entryIdOf(e);
      return [{ ...r, ...(sc ? { character: sc } : {}), item: id === r.item.id ? r.item : { ...r.item, id }, post: r.item.id, slide: e.slide, file: e.file ?? null }];
    });
  }, [known, items, chars, prof.profiles, marks]);
  const rowById = useMemo(() => new Map(rows.map((r) => [r.item.id, r])), [rows]);

  // ── the outputs (the Feed's tiles, in the view's sort) ──
  const charNames = useMemo(() => new Map(chars.map((c) => [c.id, c.name])), [chars]);
  const outByRow = useMemo(() => new Map(known.outputs.map((o) => [o.row.id, o])), [known]);
  const outAll = useMemo(() => savedOutputTiles(known.outputs), [known]);
  // SB2: the outputs' runs (the Feed's read, shared) — what each was made from, for the lightbox's Side by side
  const outJobs = useMemo(() => outAll.map((it) => it.job), [outAll]);
  const outRuns = useFeedRuns(outJobs);
  // CT2a: Send to Content Tracker — the outputs only (never a reel); nothing of it off the agency gate
  const ctFilesOf = useCallback((id: string) => outByRow.get(id)?.row.image_urls ?? null, [outByRow]);
  const ctCharOf = useCallback(
    (id: string) => {
      const row = outByRow.get(id)?.row;
      const c = row ? charOf(rowCharacterOf(row)) : null;
      return c ? { id: c.id, name: c.name } : null;
    },
    [outByRow, charOf],
  );
  const ct = useCtTiles({ tiles: outAll, filesOf: ctFilesOf, characterOf: ctCharOf, characters: chars });

  // ── FL1: the Filters popover's filters, over what the page knows ──
  /** who made each output (team mode): its run's person, else its own row's; undefined = its run is not read yet */
  const makers = useMemo(
    () => (team.mode ? new Map(outAll.map((it) => [rowIdOf(it), makerOf(it, outRuns, outByRow.get(rowIdOf(it))?.row.started_by, runUnread)])) : new Map<string, string | null | undefined>()),
    [team.mode, outAll, outRuns, outByRow],
  );
  // FL3: the people to pick from (the address's person too, before an item names them)
  const askedWho = url.more?.who;
  const peopleRows = useMemo(
    () => peopleRowsOf(team, people, [...[...(entries ?? []), ...(outputs ?? [])].flatMap((x) => x.saves.map((s) => s.saved_by)), ...makers.values(), ...(askedWho ?? [])]),
    [team, people, entries, outputs, makers, askedWho],
  );
  const flt = useMemo(() => usableMore(url.more ?? MORE_NONE, { people: peopleRows, ct: ct.connected }), [url.more, peopleRows, ct.connected]);
  const moreOn = moreCount(flt);
  const today = useDayStart();
  // Remade: the tiles' own Done rule and ✦ numbers, for one of our characters or any (`withChar` null)
  // (a character we no longer have — or not read yet — is herself still, never "any")
  const withId = flt.with;
  const withChar = useMemo(() => (withId ? (charOf(withId) ?? { id: withId, name: "", avatar: null, agencyNames: [] }) : null), [withId, charOf]);
  const remadeRunsOf = useCallback(
    (e: SavedEntry) => {
      const { runs } = runsOfEntry(uses, e);
      return withId ? runsFor(uses, runs, withId) : runs;
    },
    [uses, withId],
  );
  const madeOf = useOutputCounts(useMemo(() => (flt.remade && entries ? [...new Set(entries.flatMap(remadeRunsOf))] : []), [flt.remade, entries, remadeRunsOf]));
  const usesRead = originalUsesRead();
  const moreCtx: SavedMoreCtx = useMemo(
    () => ({
      more: flt,
      facts: {
        now: today,
        makerOf: (row) => makers.get(row),
        remadeOf: (id) => {
          const e = byId.get(id);
          const r = rowById.get(id);
          return e && r ? remadeOf({ done: isDoneFor(r, withChar), marksRead, usesRead, made: madeOf(remadeRunsOf(e)) }) : undefined;
        },
      },
    }),
    [flt, today, makers, byId, rowById, withChar, marksRead, usesRead, madeOf, remadeRunsOf],
  );
  const keptEntries = useMemo(() => {
    // (a ranked view comes filtered and in its final order: it is never ordered again here)
    const list = !entries ? [] : fromList ? sortEntries(filterEntries(entries, url), url.sort, now) : entries;
    return moreOn ? keepPassing(list, (e) => entryPasses(e, moreCtx)) : { kept: list, unread: 0 };
  }, [entries, url, fromList, now, moreOn, moreCtx]);
  const keptOutputs = useMemo(() => {
    const list = !outputs ? [] : fromList ? sortOutputs(filterOutputs(outputs, url, charNames), url.sort) : outputs;
    const k = moreOn ? keepPassing(list, (o) => outputPasses(o, moreCtx)) : { kept: list, unread: 0 };
    return { tiles: savedOutputTiles(k.kept), unread: k.unread };
  }, [outputs, url, fromList, charNames, moreOn, moreCtx]);
  const ctStateOf = ct.stateOfTile;
  const keptTiles = useMemo(() => (flt.ct ? keepPassing(keptOutputs.tiles, (it) => ctPasses(flt.ct, ctStateOf(it.key))) : { kept: keptOutputs.tiles, unread: 0 }), [keptOutputs, flt.ct, ctStateOf]);
  // SL6 (the owner 12-17: "clearly able to distinguish between generated content and content that needs to be copied or
  // is imported or saved from trending") + UA1 (12-21: "uploads should count as uploads/imported unless we move it to
  // other"): the outputs in their shelves' order — Generated first (made in the app, and uploads counted so), then the
  // uploads still Imported, then the uploads counted as Originals (above the reels); the lightbox walks them as drawn
  const upRows = useMemo(() => new Set(known.outputs.filter((o) => isUploadRow(o.row)).map((o) => o.row.id)), [known]);
  const classOfRow = useMemo(() => new Map<string, UploadClass>(known.outputs.map((o) => [o.row.id, outputClassOf(o.row)])), [known]);
  const classOf = useCallback((it: FeedItem): UploadClass => classOfRow.get(rowIdOf(it)) ?? "generated", [classOfRow]);
  /** the save an item signs ("Saved by X · 4 Nov"): the one the filters found it by */
  const signedOf = useCallback((saves: SavedEntry["saves"] | undefined) => (saves ? signedSaveOf(saves, moreOn ? moreCtx : null) : undefined), [moreOn, moreCtx]);
  // RV1: Recently saved — every item with the day its tile signs, then the days (all that is loaded; what is drawn: recentDays)
  const recentItems = useMemo(
    (): RecentTile[] =>
      !recent
        ? []
        : [
            ...keptTiles.kept.map((it) => ({ at: signedOf(outByRow.get(rowIdOf(it))?.saves)?.saved_at, shelf: classOf(it), out: it })),
            ...keptEntries.kept.map((e) => ({ at: signedOf(e.saves)?.saved_at, shelf: "original" as const, reel: entryIdOf(e) })),
          ],
    [recent, keptTiles.kept, keptEntries.kept, signedOf, outByRow, classOf],
  );
  const recentAll = useMemo(() => recentDaysOf(recentItems).flatMap((d) => d.blocks.flatMap((b) => b.items)), [recentItems]);
  // the reels, posts and pictures in the grid's order (the lightbox walks them so)
  const shownIds = recent ? recentAll.flatMap((x) => x.reel ?? []) : keptEntries.kept.map(entryIdOf);
  const shown: EntryRow[] = shownIds.map((id) => rowById.get(id)).filter((r): r is EntryRow => !!r);
  const outItems = useMemo(() => {
    if (recent) return recentAll.flatMap((x) => x.out ?? []);
    const by: Record<UploadClass, FeedItem[]> = { generated: [], imported: [], original: [] };
    for (const it of keptTiles.kept) by[classOf(it)].push(it);
    return by.imported.length || by.original.length ? [...by.generated, ...by.imported, ...by.original] : keptTiles.kept;
  }, [recent, recentAll, keptTiles.kept, classOf]);
  /** the items a filter could not answer yet: left out, and said beside the count */
  const unread = keptEntries.unread + keptOutputs.unread + keptTiles.unread;
  /** SV4: the output rows (saves) the grid shows — the Outputs heading's and the count line's number */
  const outRowsShown = useMemo(() => new Set(outItems.map(rowIdOf)).size, [outItems]);

  // ── Select mode (Trending's) ──
  const [picks, setPicks] = useState<ReadonlyMap<string, ReelRow> | null>(null);
  // the output rows picked (one Select mode with the reels': the mode = either set non-empty)
  const [outSel, setOutSel] = useState<ReadonlySet<string>>(NO_ROWS);
  // the empty set leaves the mode
  const selOn = selectModeOn(picks) || selectModeOn(outSel);
  // SV4: the outputs picked in SAVES (rows: a swap ×4 is one) — the set bar's unit; `files` = the tiles (Download)
  const outTilesAll = useMemo(() => outAll.map(outTile), [outAll]);
  const outTilesShown = useMemo(() => outItems.map(outTile), [outItems]);
  const outSet = outSavesOf(outSel, outTilesAll, outTilesShown);
  const outMore: SetMore = { n: outSet.n, hidden: outSet.hidden, allN: outSet.allN };
  const selected: ReadonlySet<string> = picks ? new Set(picks.keys()) : NONE;
  // the Studio panel (open / collapsed — null = not opened yet); it replaces the set's Copy sheet
  const [panel, setPanel] = useState<"open" | "collapsed" | null>(null);
  const panelOpen = selOn && panel === "open";
  const bar = setBarOf(selected, picks ? [...rows, ...[...picks.values()].filter((r) => !rowById.has(r.item.id))] : [], shown, savedPick);
  /** the whole set: the reels + the outputs */
  const total = bar.rows.length + outSet.n;
  /** SV4: the files of the set (a reel / post / picture one each; an output every tile it shows) — Download's count */
  const files = bar.rows.length + outSet.files;
  /** what the Studio takes of the set (a reel, a post, a picture — an output is left out) */
  const shape = setShapeOf(bar.rows as EntryRow[], outSet.n);
  // BK1: the set's reels go to the Video Studio's Character swap (one run per reel), as from Trending (it was Blueprints);
  // the character is the set's own when every reel shares one, else the page's
  const reelIds = shape.entries.filter((e) => e.kind === "reel").map((e) => e.id);
  const openSwap = () => {
    if (!reelIds.length) return;
    const forId = saveCharacterOf(bar.rows.map((r) => r.character?.id ?? null), char?.id ?? null);
    endSelect();
    router.push(swapHandoffHref(reelIds, forId));
  };
  const endSelect = () => {
    setPicks(null);
    setOutSel(NO_ROWS);
    setPanel(null);
    setAllPending(false);
  };
  useEffect(() => {
    if (!selOn) clearInputs("set");
  }, [selOn]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  useEffect(() => {
    busy.current = selOn || openKey !== null;
  }, [selOn, openKey]);
  const [sheet, setSheet] = useState(false);
  const [folderSheet, setFolderSheet] = useState(false);
  const onToggle = (id: string) => {
    const r = rowById.get(id);
    setPicks((p) => {
      if (!p || !r) return p;
      const ids = toggleOf(new Set(p.keys()), id);
      const m = new Map(p);
      if (ids.has(id)) m.set(id, r);
      else m.delete(id);
      return m;
    });
  };
  // a hold on a reel — the mode on, that reel picked (false: not taken, the release clicks as usual)
  const holdSelect = (id: string) => {
    const r = rowById.get(id);
    if (!r || !savedPick(r)) return false;
    setOpenKey(null);
    // a set emptied by a click / a paint left the mode with the panel's state as it was — a new set starts shut
    setPanel(null);
    setPicks(new Map([[id, r]]));
  };
  // a paint over a reel — set in or out (the mode is on: the paint's first reel went through the hold's own action;
  // a paint that empties the set ends it)
  const paintPick = (id: string, value: boolean) => {
    const r = rowById.get(id);
    if (!r || !savedPick(r)) return;
    setPicks((p) => (p ? setPickOf(p, id, r, value) : p));
  };
  const selectLoaded = () => {
    setPicks((p) => {
      if (!p) return p;
      const ids = selectAllOf(new Set(p.keys()), shown, savedPick);
      const m = new Map(p);
      for (const r of shown) if (ids.has(r.item.id) && !m.has(r.item.id)) m.set(r.item.id, r);
      return m;
    });
    // every finished output the filters leave
    setOutSel((s) => selectAllRows(s, outItems, selectableItem));
  };
  // Select all takes every entry — with pages still to read the rest loads first (the effect under the paging picks
  // once it is in); a second press while it loads asks again
  const [allPending, setAllPending] = useState(false);
  const selectAll = () => {
    if (!hasMore) return selectLoaded();
    setAllPending(true);
    fetchPage(LIST_MAX);
  };
  // the outputs' Select mode (the Feed's rules: a finished output picks its ROW)
  const outOf = (key: string) => outAll.find((x) => x.key === key);
  const onOutToggle = (key: string) => {
    const it = outOf(key);
    if (it) setOutSel((s) => toggleRow(s, it, selectableItem));
  };
  // the hover box / the hold on an output — the mode on with its row (the reels' map empty, not null: a reel click adds)
  const onOutHold = (key: string) => {
    const it = outOf(key);
    if (!it || !selectableItem(it)) return false;
    setOpenKey(null);
    setPanel(null);
    setPicks(new Map());
    setOutSel(toggleRow(NO_ROWS, it, selectableItem));
  };
  const onOutPaint = (key: string, value: boolean) => {
    const it = outOf(key);
    if (it) setOutSel((s) => setRow(s, it, value, selectableItem));
  };
  // Clear empties the set — and the empty set leaves the mode
  const clearSel = endSelect;
  // Esc collapses the Studio panel to its bar (its picks stay); the folder picker takes its own Esc first
  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[data-save-picker]")) setPanel("collapsed");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelOpen]);
  const hideTabBar = phone && (selOn || (trashView && !!trash.phoneBar));

  // ── the pointers in this view: a reel's / an output's save(s) in scope → the move groups / the remove ──
  /** the move groups of these reels and output rows: each leaves EVERY folder it sits in here (SV1 audit: every save in
   *  scope, as Remove — not only the newest); `skipped` = the picked ones with no save in this view */
  const movesOf = (ids: readonly string[], outRows: readonly string[] = []) =>
    moveGroupsOf(ids, outRows, (id) => byId.get(id)?.saves, (r) => outByRow.get(r)?.saves);
  const groupsOf = (ids: readonly string[], outRows: readonly string[] = []) => movesOf(ids, outRows).groups;
  const allView = !url.folder;
  const removeLabel = allView ? SAVED_COPY.removeFromSaved : SAVED_COPY.removeFromFolder;
  /** Remove: in a folder, the saves of this view (the folder's, and its subfolders' with the toggle on); under All saved,
   *  every folder's (the reel leaves Saved) — the pointers only */
  /** → what was NOT sent (SV1 audit: a picked item with no save in this view — the caller never counts it as removed) */
  const removeIds = async (ids: readonly string[], outRows: readonly string[] = []): Promise<{ ids: string[]; outputs: string[] }> => {
    if (allView) {
      await unsaveItems(null, ids, outRows);
      return { ids: [], outputs: [] };
    }
    const { groups, skipped } = movesOf(ids, outRows);
    for (const g of groups) await unsaveItems(g.from, g.ids, g.outputs);
    return skipped;
  };
  // the lightbox steps to the neighbour when its reel (or output, or picture) leaves the view (a move / a remove) — `id` =
  // the entry's id (an output: its row id); a key belongs to it by entryOfLbKey
  const stepAway = (id: string) => {
    const mine = (k: string) => entryOfLbKey(k) === id;
    const keys = (outLb.some((x) => mine(x.key)) ? outLb : lbItems).map((x) => x.key);
    const i = keys.findIndex(mine);
    const next = keys.slice(i + 1).find((k) => !mine(k)) ?? keys.slice(0, Math.max(0, i)).reverse().find((k) => !mine(k)) ?? null;
    setOpenKey(next);
  };
  const noteOfSave = (s: SaveRef): LbNote => ({ id: s.id, folder: s.folder, note: s.note, characterId: s.character_id });
  const lbSaved: LbSaved = {
    onSaved: () => reload(),
    inOf: (id) => {
      const e = byId.get(id);
      const s = e?.saves[0];
      if (!s) return null;
      return { folderId: s.folder_id, path: e!.saves.length > 1 ? `${s.folder} · +${e!.saves.length - 1}` : s.folder };
    },
    groupsOf: (id) => groupsOf([id]),
    byOf: (id) => {
      const s = signedOf(byId.get(id)?.saves);
      return saverRowOf(saverOf(s), s?.saved_at);
    },
    // SN1: the note of each save in this view, newest first
    notesOf: (id) => (byId.get(id)?.saves ?? []).map(noteOfSave),
    onNoted: () => reload(),
    onChanged: (id) => {
      stepAway(id);
      reload();
    },
    onRemove: async (id) => {
      try {
        await removeIds([id]);
        stepAway(id);
        reload();
      } catch (e) {
        toast({ kind: "err", title: SAVED_COPY.removeFromFolder, detail: e instanceof Error ? e.message : String(e) });
      }
    },
    removeLabel,
  };
  // UA1: count uploaded files as Generated / Original / back to Imported (the Lightbox, the right-click menu) — the
  // lists and the tree re-read; a toast says how many changed
  const countAs = async (rowIds: readonly string[], as: UploadClass) => {
    try {
      const { changed } = await countUploadsAs(rowIds, as);
      toast(changed ? { title: COUNT_AS_COPY.done(changed, as) } : { title: COUNT_AS_COPY.none });
    } catch (e) {
      toast({ kind: "err", title: COUNT_AS_COPY.failed, detail: e instanceof Error ? e.message : String(e) });
    }
  };
  // the outputs' lightbox — the same rows on the output's ROW (its id)
  const lbOutSaved: LbSaved = {
    target: "output",
    onSaved: () => reload(),
    inOf: (rowId) => {
      const o = outByRow.get(rowId);
      const s = o?.saves[0];
      if (!o || !s) return null;
      return { folderId: s.folder_id, path: o.saves.length > 1 ? `${s.folder} · +${o.saves.length - 1}` : s.folder };
    },
    groupsOf: (rowId) => groupsOf([], [rowId]),
    byOf: (rowId) => {
      const s = signedOf(outByRow.get(rowId)?.saves);
      return saverRowOf(saverOf(s), s?.saved_at);
    },
    // UA1: an uploaded file's category (Imported · Generated · Original) and the Lightbox's change of it
    countsAsOf: (rowId) => {
      const o = outByRow.get(rowId);
      return o ? uploadClassOf(o.row) : null;
    },
    onCountAs: (rowId, as) => countAs([rowId], as),
    notesOf: (rowId) => (outByRow.get(rowId)?.saves ?? []).map(noteOfSave),
    onNoted: () => reload(),
    onChanged: (rowId) => {
      stepAway(rowId);
      reload();
    },
    onRemove: async (rowId) => {
      try {
        await removeIds([], [rowId]);
        stepAway(rowId);
        reload();
      } catch (e) {
        toast({ kind: "err", title: SAVED_COPY.removeFromFolder, detail: e instanceof Error ? e.message : String(e) });
      }
    },
    removeLabel,
  };

  // the set bar's Move to… · Remove
  // `notSent` (a set's move): the picked items with no save in this view (never counted as moved)
  const [picker, setPicker] = useState<{ mode: PickerMode; anchor: DOMRect | null; notSent?: number } | null>(null);
  // Esc leaves the mode (the Studio panel and the folder picker take their own Esc first)
  useEffect(() => {
    if (!selOn || panelOpen || picker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        setPicks(null);
        setOutSel(NO_ROWS);
        setPanel(null);
        setAllPending(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selOn, panelOpen, picker]);
  // Download — the picked reels' files; then the picked outputs' rows (a second run — one busy state over both)
  const dlReels = useDownloadSet("saved", "Saved");
  const dlOut = useDownloadSet("rows", "Saved");
  const dl = { busy: dlReels.busy || dlOut.busy, download: dlReels.download };
  const setDownload = () =>
    void (async () => {
      if (bar.rows.length) await dl.download(bar.rows.map((r) => r.item.id));
      if (outSet.rows.length) await dlOut.download(outSet.rows);
    })();
  /** the set's count less what was not sent: the skipped reels and output rows (SV4: saves — Remove {n}'s unit) */
  const sentOf = (skipped: { ids: string[]; outputs: string[] }) => {
    const notSent = new Set(skipped.ids).size + new Set(skipped.outputs).size;
    return { sent: Math.max(0, total - notSent), notSent };
  };
  const setMove = (anchor: DOMRect | null) => {
    const m = movesOf(bar.rows.map((r) => r.item.id), outSet.rows);
    setPicker({ mode: { kind: "move", groups: m.groups }, anchor, notSent: sentOf(m.skipped).notSent });
  };
  // SN1: the note of what Select mode holds — one save per picked item (note.ts noteSaveOf)
  const [noting, setNoting] = useState<{ targets: readonly LbNote[]; anchor: DOMRect } | null>(null);
  const pickedNotes = (): LbNote[] =>
    [...bar.rows.map((r) => byId.get(r.item.id)?.saves), ...outSet.rows.map((r) => outByRow.get(r)?.saves)].flatMap((saves) => {
      const s = noteSaveOf(saves ?? []);
      return s ? [noteOfSave(s)] : [];
    });
  const setNote = (anchor: DOMRect) => {
    const targets = pickedNotes();
    if (targets.length) setNoting({ targets, anchor });
  };
  // SV1 audit: one Remove at a time (a double click sends nothing twice); the list is read again whatever the answer
  const removing = useRef(false);
  const setRemove = async () => {
    if (removing.current) return;
    removing.current = true;
    const ids = bar.rows.map((r) => r.item.id);
    try {
      const { sent, notSent } = sentOf(await removeIds(ids, outSet.rows));
      if (sent > 0) toast({ kind: "ok", title: SAVED_COPY.removed(sent), ...(notSent ? { detail: SV_AUDIT_COPY.notHere(notSent) } : {}) });
      else toast({ kind: "err", title: SV_AUDIT_COPY.nothingRemoved, detail: SV_AUDIT_COPY.notHere(notSent) });
      setPicks(new Map());
      setOutSel(NO_ROWS);
    } catch (e) {
      toast({ kind: "err", title: SAVED_COPY.remove, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      removing.current = false;
      reload();
    }
  };

  // ── the URL (SL2: the view's query — nav) ──
  const setUrl = (patch: Partial<SavedUrl>) => {
    setOpenKey(null);
    nav.replace(savedSearch({ ...url, q, ...patch }));
  };
  // (an address with several people keeps the one who filters); SL1: a filter that keeps one kind sets From to it, and
  // From set to the other kind clears it (withFromOf) — the row always says which kinds the grid holds
  const setMore = (patch: Partial<SavedMore>) => setUrl({ more: withFromOf({ ...(url.more ?? MORE_NONE), ...(flt.who.length ? { who: flt.who } : {}) }, patch) });
  const setKind = (k: string) => setMore({ kind: k === "all" ? null : (k as OutputKind) });
  const setFrom = (k: string) => setMore({ from: k === "all" ? null : (k as SavedFrom) });
  /** the popover's Clear: its own filters (Kind stays — it is the row's; From too, unless one of them had set it) */
  const clearPopover = () => setMore({ by: "saved", who: [], ct: null, remade: null, with: null, when: null });
  /** the empty result's way out: every filter off (the folder and the sort stay) */
  const clearFilters = () => {
    setQDraft("");
    setUrl({ type: null, character: null, q: "", more: undefined });
  };
  const setQ = (v: string) => {
    setQDraft(v);
    nav.replace(savedSearch({ ...url, q: v }));
  };
  /** SL6: the view is All generations (below: goAllGenerated) */
  const allGenOn = !url.folder && !trashView && flt.from === "ours" && !q.trim() && popoverCount(flt) === 0;
  const goFolder = (id: string | null) => {
    setOpenKey(null);
    endSelect();
    setFolderSheet(false);
    // SL3: a folder opened shows its subfolders in the pane too (model.buildTree), kept open
    if (id && !openSet.has(id) && findNode(folders, id)?.children.length) toggleOpen(id);
    // SL6: out of All generations, From goes back to All (Kind stays)
    nav.push(savedSearch({ ...url, q, folder: id, trash: false, ...(allGenOn ? { more: { ...MORE_NONE, kind: flt.kind } } : {}) }));
  };
  /** SL6: All generations — every generation wherever it is filed: All saved, From = Generated (the search and the
   *  other filters off; Kind and the sort stay) */
  const goAllGenerated = () => {
    setOpenKey(null);
    endSelect();
    setFolderSheet(false);
    setQDraft("");
    nav.push(savedSearch({ ...url, q: "", folder: null, trash: false, type: null, character: null, more: { ...MORE_NONE, kind: flt.kind, from: "ours" } }));
  };
  /** Saved › Trash */
  const goTrash = () => {
    setOpenKey(null);
    endSelect();
    setFolderSheet(false);
    nav.push(savedSearch({ ...url, q, folder: null, trash: true, ...(allGenOn ? { more: { ...MORE_NONE, kind: flt.kind } } : {}) }));
  };

  // ── the folders ──
  const onCreate = async (name: string, parent: string | null): Promise<string | null> => {
    try {
      const r = await createSavedFolder(name, parent);
      if (parent && !openSet.has(parent)) toggleOpen(parent);
      void r;
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  };
  const onRename = async (id: string, name: string): Promise<string | null> => {
    try {
      await renameSavedFolder(id, name);
      reload();
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  };
  const onDelete = async (id: string, count: number): Promise<string | null> => {
    try {
      await deleteSavedFolder(id, count > 0);
      const gone = url.folder && (url.folder === id || ancestorsOf(folders, url.folder).includes(id));
      if (gone) goFolder(null);
      else reload();
      return null;
    } catch (e) {
      // SV1 audit: a refused delete reads the list again too (deleteSavedFolder re-reads the tree)
      reload();
      return e instanceof Error ? e.message : String(e);
    }
  };
  /** EF1: the folder and its subfolders stay (open as they are), their saves leave — the open list reads again */
  const onEmpty = async (id: string): Promise<string | null> => {
    try {
      await emptySavedFolder(id);
      reload();
      return null;
    } catch (e) {
      reload();
      return e instanceof Error ? e.message : String(e);
    }
  };
  // ── the drag onto a folder of the pane (SD1) ──
  /** the set a drag may carry — the set bar's own: the picked reels' entries and output rows */
  const dragSet: DragItems = { ids: bar.rows.map((r) => r.item.id), outputs: outSet.rows };
  const beginDrag = (tile: { id: string } | { row: string }, front: string | null, e: React.DragEvent<HTMLDivElement>) => {
    const d = dragItemsOf(tile, dragSet);
    e.dataTransfer.setData(DRAG_TYPE, dragDataOf(d));
    e.dataTransfer.setData("text/plain", [...d.ids, ...d.outputs].join("\n"));
    e.dataTransfer.effectAllowed = "move";
    // more than one → the stack under the cursor, each tile's own picture (a video's still, never its file)
    if (d.ids.length + d.outputs.length < 2) return;
    const pressed = "id" in tile ? tile.id : tile.row;
    const thumbOf = (id: string): string | null => {
      if (id === pressed && front) return front;
      const r = rowById.get(id) ?? picks?.get(id);
      if (r) return tileStillOf(entryMedia({ item: r.item, slide: null, file: null, ...(r as Partial<EntryRow>) }));
      return stillOfOut(outAll.find((x) => rowIdOf(x) === id));
    };
    showDragStack(e.dataTransfer, dragStackOf([...d.ids, ...d.outputs], thumbOf, pressed));
  };
  // stable for the grids' memoized tiles: the page's latest state is read as the drag starts
  const dragNow = useRef({ beginDrag, outOf });
  useEffect(() => {
    dragNow.current = { beginDrag, outOf };
  });
  const onReelDrag = useCallback((id: string, e: React.DragEvent<HTMLDivElement>) => dragNow.current.beginDrag({ id }, null, e), []);
  // SL5: a tile's saved tag pressed → where it is saved (the saves this view holds at once, then every folder — readWhere)
  const openWhere = (of: WhereOf, saves: readonly SaveRef[] | undefined, el: HTMLElement) => {
    whereAnchor.current = el;
    const mine = (saves ?? []).map((x): WhereSave => ({ folder_id: x.folder_id, saved_by: x.saved_by ?? null, saved_at: x.saved_at }));
    const ask = ++whereAsk.current;
    setWhere({ saves: mine, read: false });
    readWhere(createClient() as never, of)
      .then((all) => ask === whereAsk.current && setWhere((w) => (w ? { saves: all, read: true } : w)))
      .catch(() => ask === whereAsk.current && setWhere((w) => (w ? { ...w, read: true } : w)));
  };
  const whereNow = useRef<{ reel: (id: string, el: HTMLElement) => void; out: (key: string, el: HTMLElement) => void } | null>(null);
  useEffect(() => {
    whereNow.current = {
      reel: (id, el) => {
        const r = rowById.get(id) as EntryRow | undefined;
        if (r) openWhere({ kind: "entry", id: r.post ?? r.item.id, slide: r.slide ?? null }, byId.get(id)?.saves, el);
      },
      out: (key, el) => {
        const row = key.split("#")[0];
        openWhere({ kind: "output", id: row }, outByRow.get(row)?.saves, el);
      },
    };
  });
  const onReelSavedTag = useCallback((id: string, el: HTMLElement) => whereNow.current?.reel(id, el), []);
  const onOutSavedTag = useCallback((key: string, el: HTMLElement) => whereNow.current?.out(key, el), []);
  const onOutDrag = useCallback((key: string, e: React.DragEvent<HTMLDivElement>) => {
    const it = dragNow.current.outOf(key);
    if (it) dragNow.current.beginDrag({ row: rowIdOf(it) }, stillOfOut(it), e);
    else e.preventDefault();
  }, []);
  /** a move's toast (the set bar's Move to… and a drop): what was already there, what is gone from this view, and Undo when
   *  the answers prove it exact (useSaved moveSavedGroups) */
  const moveToast = (r: { n: number; already: number; folder: { id: string | null; path: string }; back?: MoveGroup[] | null }, notSent: number) => {
    if (r.n <= 0) return toast({ kind: "err", title: SV_AUDIT_COPY.nothingMoved, detail: SV_AUDIT_COPY.notHere(notSent) });
    const detail = moveDetailOf(r.already, notSent);
    const { back } = r;
    const at = r.folder.id;
    toast({
      kind: "ok",
      title: SAVED_COPY.movedTo(r.folder.path),
      ...(detail ? { detail } : {}),
      ...(back && at ? { ms: UNDO_MS, action: { label: SAVED_DROP_COPY.undo, run: () => void undoMove(back, at) } } : {}),
    });
  };
  const undoMove = async (back: MoveGroup[], movedTo: string) => {
    try {
      const { n, of } = await undoSavedMove(back, movedTo);
      const paths = back.map((g) => findNode(folders, g.from)?.path ?? "");
      if (n > 0) toast({ kind: "ok", title: SAVED_DROP_COPY.movedBack(paths), ...(n < of ? { detail: SV_AUDIT_COPY.notHere(of - n) } : {}) });
      else toast({ kind: "err", title: SAVED_DROP_COPY.notMovedBack, detail: SV_AUDIT_COPY.notHere(of) });
    } catch (e) {
      toast({ kind: "err", title: SAVED_DROP_COPY.notMovedBack, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      reload();
    }
  };
  /** SG1's question about a drop of outputs made for another character (the picker's own, asked here: a drop has no
   *  picker) */
  const [dropAsk, setDropAsk] = useState<{ guard: SaveGuard; items: DragItems; to: string } | null>(null);
  // what the drag carried, dropped on a folder: the set bar's Move to… (from a folder), or saved there too (from All saved)
  const dropOn = async (to: string, items: DragItems, asked = false) => {
    // one write at a time (a Remove still running)
    if (removing.current) return;
    const plan = dropPlanOf(items, to, allView, (id) => byId.get(id)?.saves, (r) => outByRow.get(r)?.saves);
    const path = findNode(folders, to)?.path ?? "";
    if (plan.kind === "here") return toast({ kind: "ok", title: SAVED_DROP_COPY.here(path) });
    if (plan.kind === "gone") {
      toast({ kind: "err", title: SV_AUDIT_COPY.nothingMoved, detail: SV_AUDIT_COPY.notHere(plan.skipped) });
      return reload();
    }
    removing.current = true;
    try {
      const outs = plan.kind === "move" ? plan.groups.flatMap((g) => g.outputs) : plan.outputs;
      const facts = !asked && outs.length ? await readGuardFacts(outs).catch(() => null) : null;
      if (facts) {
        const others = new Set(plan.kind === "move" ? plan.groups.flatMap((g) => g.ids) : plan.ids).size;
        const guard = saveGuardOf({ op: plan.kind, folderId: to, tree: folders, items: plan.kind === "move" ? moveGuardItems(plan.groups, facts.items) : facts.items, others, names: facts.names });
        if (guard) return setDropAsk({ guard, items, to });
      }
      if (plan.kind === "move") {
        const r = await moveSavedGroups(plan.groups, to);
        moveToast({ n: r.moved + r.already, already: r.already, folder: r.folder ?? { id: to, path }, back: r.back }, plan.skipped);
      } else {
        const a = plan.ids.length ? await saveToFolder(to, plan.ids, byId.get(plan.ids[0])?.saves[0]?.character_id ?? null) : null;
        const b = plan.outputs.length ? await saveOutputsToFolder(to, plan.outputs) : null;
        // SN1: each reel's note comes with it into the new folder
        const noted = new Map<string, string[]>();
        for (const id of plan.ids) {
          const note = byId.get(id)?.saves.find((s) => s.note)?.note;
          if (note) noted.set(note, [...(noted.get(note) ?? []), id]);
        }
        for (const [note, ids] of noted) await saveToFolder(to, ids, byId.get(ids[0])?.saves[0]?.character_id ?? null, note);
        const left = plan.skipped + (a?.missing.length ?? 0) + (b?.missing.length ?? 0);
        toast({ kind: "ok", title: SAVED_COPY.savedTo((a ?? b)?.folder.path ?? path), ...(left ? { detail: SV_AUDIT_COPY.notHere(left) } : {}) });
      }
      // SV1 audit: what was dropped leaves the selection (a later Remove never counts it again) — the whole set dropped =
      // Select mode left; a tile dragged alone leaves the others picked
      const ids = new Set(items.ids);
      const rowsOut = new Set(items.outputs);
      setPicks((p) => (p ? new Map([...p].filter(([id]) => !ids.has(id))) : p));
      setOutSel((s) => new Set([...s].filter((r) => !rowsOut.has(r))));
      reload();
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      const picked = items.ids.some((id) => selected.has(id)) || items.outputs.some((r) => outSel.has(r));
      toast({ kind: "err", title: SAVED_COPY.moveTo, detail: picked ? `${why} ${SAVED_DROP_COPY.kept}` : why });
      reload();
    } finally {
      removing.current = false;
    }
  };
  const onDrop = (folderId: string, e: React.DragEvent) => {
    if (upload.takeDrop(folderId, e)) return;
    const items = readDragData(e.dataTransfer.getData(DRAG_TYPE));
    if (items.ids.length || items.outputs.length) void dropOn(folderId, items);
  };

  // ── the tiles and the lightbox ──
  // a picture's tile = its own file (SV2b: the pinned one, else media[slide] — entryMedia) and its corner `{slide + 1}/{N}`;
  // Select takes every entry (savedPick)
  const tiles: GridRow[] = shown.map((r) => {
    const m = entryMedia(r);
    const saves = byId.get(r.item.id)?.saves;
    const s0 = signedOf(saves);
    return {
      id: r.item.id,
      // the top tag = the person who added the trend to the app (name only, no followed profiles); the bookmark tag = who
      // saved it and the day — SL5: never where (a press on it shows where: SavedWhere)
      t: { ...tileOf(r, flt.remade ? withChar : char, chars, { phone, slide: r.slide }), saved: 0, by: savedAddedTagOf(r.item), savedBy: savedByTagOf(s0), note: noteOfSaves(saves) },
      media: m ? { kind: m.kind, url: m.url, poster_url: m.poster_url } : null,
      pick: savedPick(r),
    };
  });
  const lbOfRow = (r: (typeof shown)[number]): LbItem[] => {
    const s0 = signedOf(byId.get(r.item.id)?.saves);
    const where = s0?.folder ?? null;
    const n = r.item.type === "carousel" ? r.item.media.length : 1;
    // the items carry the post's own id (`post`, Do manually, Save to…); a picture's id = its address (lbItemsOfEntry)
    const real = r.slide === null ? r : { ...r, item: { ...r.item, id: r.post } };
    return lbItemsOfEntry(real, r.slide, undefined, r.file).map((x) => {
      const i = x.post?.index ?? 0;
      // + " · Saved by Daniel · 4 Nov" in team mode (metaOf)
      const sub = metaOf(where ? (n > 1 ? `${where} · ${i + 1}/${n}` : where) : null, s0);
      return sub ? { ...x, sub } : x;
    });
  };
  const lbItems = shown.filter((r) => entryMedia(r)?.url).flatMap(lbOfRow);
  // SV2b: a lightbox item's picture entry → its pinned file's URL (Download takes it as is); a whole post's slide → none
  const pinnedUrlOfLb = (it: LbItem): string | null => {
    const e = byId.get(entryOfLbKey(it.key));
    return e ? (pinnedOf(e)?.url ?? null) : null;
  };
  const openEntry = openKey ? byId.get(entryOfLbKey(openKey)) : undefined;
  const lbHint = openEntry?.saves[0]?.character_id ?? char?.id ?? null;
  // the outputs' walk (the finished ones, in the block's order), each with its folder as the second line
  // SL5: the outputs' saved tag = who saved it (the Feed tile's tag, words given here — never where; its press: SavedWhere)
  const outSavedTags = trashView ? undefined : new Map(known.outputs.flatMap((o) => { const t = savedByTagOf(signedOf(o.saves)); return t ? [[o.row.id, t] as const] : []; }));
  const outNotes = trashView ? undefined : new Map(known.outputs.flatMap((o) => { const n = noteOfSaves(o.saves); return n ? [[o.row.id, n] as const] : []; }));
  // SL5: the popup's rows — one per folder still in the tree (the newest save there), who saved it there and the day
  const whereRows: WhereRow[] = [];
  for (const w of where?.saves ?? []) {
    const n = findNode(folders, w.folder_id);
    if (!n || whereRows.some((r) => r.folderId === w.folder_id)) continue;
    whereRows.push({ folderId: w.folder_id, path: n.path, who: saverOf(w), date: savedOnDate(w.saved_at) });
  }
  // SL5: who generated it, on every finished output (the Feed's FT1 tag, bottom left — the maker's name and day).
  // SL6: with its mark — a spark (made in the app) or an arrow up (an uploaded file); no name known (one person on the
  // account, a maker not recorded) → "Generated" / "Uploaded"
  const madeByOf = (it: FeedItem) => saverName(team.mode, makers.get(rowIdOf(it)), people);
  const madeAtOf = (it: FeedItem) => (Number.isFinite(it.job.startedAt) ? new Date(it.job.startedAt).toISOString() : null);
  const madeTagOf = (it: FeedItem): TileTagValue => {
    const up = upRows.has(rowIdOf(it));
    const who = madeByOf(it);
    const date = savedOnDate(madeAtOf(it));
    const name = who ?? (up ? SAVED_COPY.uploadTag : SAVED_COPY.madeTag);
    const tip = who ? (up ? SAVED_COPY.uploadTip : SAVED_COPY.madeTip)(date ? `${who} · ${date}` : who) : date ? `${name} · ${date}` : name;
    return { name, date, tip, mark: up ? "upload" : "made" };
  };
  const outGrid = withByTags(outItems, madeTagOf);
  const genGrid = upRows.size ? outGrid.filter((it) => classOf(it) === "generated") : outGrid;
  const upGrid = upRows.size ? outGrid.filter((it) => classOf(it) === "imported") : [];
  const origUpGrid = upRows.size ? outGrid.filter((it) => classOf(it) === "original") : [];
  const genRows = new Set(genGrid.map(rowIdOf)).size;
  const upRowsShown = new Set(upGrid.map(rowIdOf)).size;
  const origUpRows = new Set(origUpGrid.map(rowIdOf)).size;
  const outLb = lightboxItemsOf(withRunFrom(outItems.filter((it) => it.status === "done" && it.url), outRuns), outItems, (it) => whoRowOf(team.mode, makers.get(rowIdOf(it)), people, madeAtOf(it))).map((x) => {
    const s0 = signedOf(outByRow.get(x.key.split("#")[0])?.saves);
    // the folder + " · Saved by Daniel · 4 Nov" in team mode (metaOf)
    const sub = metaOf(s0?.folder ?? null, s0);
    return sub ? { ...x, sub } : x;
  });
  // UN1 (2026-12-17, Bartolic: "one click to unsave … anywhere"): a tile's one-click Remove — the Lightbox's Remove (this
  // view's saves: the folder's, or every folder under All saved), from the tile's corner on hover; the shell's Undo toast
  const removeNow = useRef<{ reel: (id: string) => void; out: (key: string) => void } | null>(null);
  useEffect(() => {
    const go = async (ids: string[], outs: string[], id: string) => {
      try {
        await removeIds(ids, outs);
        if (openKey && entryOfLbKey(openKey) === id) stepAway(id);
        reload();
      } catch (e) {
        toast({ kind: "err", title: removeLabel, detail: e instanceof Error ? e.message : String(e) });
      }
    };
    removeNow.current = {
      reel: (id) => void go([id], [], id),
      out: (key) => {
        const row = key.split("#")[0];
        void go([], [row], row);
      },
    };
  });
  const onReelUnsave = useCallback((id: string) => removeNow.current?.reel(id), []);
  const onOutUnsave = useCallback((key: string) => removeNow.current?.out(key), []);
  const unsaveWords = useMemo(() => ({ label: removeLabel, tip: `${removeLabel} (Undo in the toast)` }), [removeLabel]);
  // CP1: Compare — the set's reels and pictures, then its outputs, side by side in the Lightbox (each opens in its own
  // kind's Lightbox: a reel as Trending's, an output as the Feed's)
  const [comparing, setComparing] = useState(false);
  if (comparing && !selOn) setComparing(false);
  // SU1: files from the computer — the drop anywhere on the page, the Upload button; no folder open → the picker asks
  // where (`pendingFiles` until it answers)
  const pendingFiles = useRef<File[]>([]);
  const upload = useSavedUpload({
    on: !embed,
    blocked: openKey !== null || !!picker || comparing || !!dropAsk,
    folder: trashView ? null : node,
    folders,
    onPick: (files) => {
      pendingFiles.current = files;
      setPicker({ mode: { kind: "upload", n: files.length }, anchor: null });
    },
  });
  // OP8 D6: nothing selected = nothing walked; the outputs picked by key once (each key's first row, as before), not a
  // find per output (O(outputs²) on every render)
  const outPicked = new Set<string>();
  if (outSel.size > 0) {
    const firstOf = new Map<string, (typeof outItems)[number]>();
    for (const o of outItems) if (!firstOf.has(o.key)) firstOf.set(o.key, o);
    for (const [k, o] of firstOf) if (outSel.has(rowIdOf(o))) outPicked.add(k);
  }
  const compareItems = [
    ...(selected.size > 0 ? shown.filter((r) => selected.has(r.item.id) && entryMedia(r)?.url).flatMap(lbOfRow) : []),
    ...(outPicked.size > 0 ? outLb.filter((x) => outPicked.has(x.key)) : []),
  ];
  const outKeys = new Set(outLb.map((x) => x.key));
  const compareKindOf = (x: LbItem): CompareKind =>
    outKeys.has(x.key)
      ? { kind: "output", props: { saved: lbOutSaved } }
      : { kind: "reel", props: { variant: "trending", onDownload: (it) => download(it.post?.id ?? entryOfLbKey(it.key), it.post?.index ?? 0, pinnedUrlOfLb(it)), characterHint: byId.get(entryOfLbKey(x.key))?.saves[0]?.character_id ?? char?.id ?? null, saved: lbSaved } };
  const compareTool = { n: compareItems.length, onClick: () => setComparing(true) };
  // CT2a: the outputs' lightbox sends the file shown
  const ctLbAction = (x: LbItem) => {
    const t = ct.targetOfTile(x.key);
    return t ? <CtSendButton state={ct.markOf([t])} busy={ct.busy} onSend={() => void ct.send([t])} /> : null;
  };
  // SL2: the Studio's action in each lightbox's top row (Put in the bar), beside the Content Tracker's on an output
  const lbEntryOf = embed?.lbEntry;
  const lbEntryAction = lbEntryOf
    ? (x: LbItem) => {
        const e = byId.get(entryOfLbKey(x.key));
        return e ? lbEntryOf(e) : null;
      }
    : undefined;
  const lbOutOf = embed?.lbOutput;
  const lbOutAction =
    lbOutOf || ct.connected
      ? (x: LbItem) => {
          const it = outItems.find((o) => o.key === x.key);
          const put = lbOutOf && it ? lbOutOf(it) : null;
          const send = ct.connected ? ctLbAction(x) : null;
          return put && send ? (
            <>
              {put}
              {send}
            </>
          ) : (
            (put ?? send)
          );
        }
      : undefined;
  // Download original: the post's picture on show (a picture entry's own; a reel / the tile's button its first). SV2b: a
  // picture with its own stored file downloads THAT file (already on our storage — no copy call); else the copy as before
  const download = useCallback(async (id: string, index = 0, pinned: string | null = null) => {
    try {
      if (pinned) return void (await downloadUrl(pinned));
      const res = await fetch("/api/trending/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, media: [index] }) });
      const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedFile[]; error?: unknown } | null;
      const f = d?.files?.[0];
      if (!res.ok || !f?.url) throw new Error(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`);
      await downloadUrl(f.url);
    } catch (e) {
      toast({ title: "Not downloaded", detail: e instanceof Error ? e.message : String(e) });
    }
  }, []);
  useEffect(() => {
    if (!openKey) return;
    // a reel's tile by its entry's id (a picture's `<id>#<n>`); an output's by its key
    (scroller.current?.querySelector(`.tr-tile[data-id="${CSS.escape(entryOfLbKey(openKey))}"]`) ?? scroller.current?.querySelector(`.fd-tile[data-key="${CSS.escape(openKey)}"]`))?.scrollIntoView({ block: "nearest" });
  }, [openKey]);

  // ── the pages ──
  // the next page: the sentinel's LIST_PAGE, the rest at LIST_MAX (a filter, a sort, Select all) — one read at a time; it
  // joins the loaded pages only where they end (a page read before a re-read is dropped)
  const paging = useRef(false);
  // every page that came (joined or dropped; `pagesIn`, above) makes the observer and the rest's loop look again; a failed one does not (no
  // loop on a server that keeps refusing — the next scroll asks again)
  const nextRanked = rank.next;
  const fetchPage = useCallback(
    (limit: number) => {
      if (!fromList) return nextRanked(limit);
      if (!data?.has_more || paging.current) return;
      paging.current = true;
      const key = listKey;
      readSavedList(url.folder, sub, { offset: data.offset + data.limit, limit })
        .then((page) => {
          paging.current = false;
          onPage();
          setList((l) => {
            const joined = l.key === key && l.data ? appendSavedPage(l.data, page) : null;
            return joined ? { ...l, data: joined } : l;
          });
        })
        .catch(() => {
          // a page that did not come: the sentinel asks again when it next comes into view (Select all: a second press)
          paging.current = false;
        });
    },
    [data, listKey, url.folder, sub, fromList, nextRanked, onPage],
  );
  // the grid's end in view (1 600 px ahead, in the scroller — SF1: further than loadAhead asks for pictures) → the next page; the observer is made again with every page,
  // so a sentinel still in view after one asks for the next
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) fetchPage(LIST_PAGE);
      },
      { root: scrollerEl(), rootMargin: "0px 0px 1600px 0px" },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [sentinel, fetchPage, pagesIn, scrollerEl]);
  // a filter, a sort or Select all works on every entry: the rest loads first, a page after the other
  // (SV3: a ranked view is the whole list's already, Type / Character / search included: only the popover's read it all)
  const filtering = fromList ? !windowedList({ type: url.type, character: url.character, q, more: flt }, url.sort) : moreOn > 0;
  // SV1 audit: `Select all {n}` counts what is not read yet too (Select all takes every entry and output)
  const notLoaded = selectAllMissingOf(data && hasMore ? { filtering, entryTotal: data.entry_total, entriesLoaded: data.entries.length, outputTotal: data.output_total, outputsLoaded: (data.outputs ?? []).length } : null);
  const more: SetMore = { ...outMore, allN: outMore.allN + notLoaded };
  useEffect(() => {
    if (filtering || allPending) fetchPage(LIST_MAX);
  }, [filtering, allPending, fetchPage, pagesIn]);
  // Select all pressed while pages were missing: everything is in → pick it all
  useEffect(() => {
    if (!allPending || hasMore) return;
    queueMicrotask(() => {
      setAllPending(false);
      selectLoaded();
    });
  });
  const sentinelEl = <div ref={setSentinel} className="svd-more" aria-hidden="true" data-saved-more />;

  // ── the strip's tools: desktop shape · − · +; the phone the Filter ──
  const badge = (url.sort !== "saved" ? 1 : 0) + (q.trim() ? 1 : 0) + moreOn;
  const zoomBy = (d: number) => {
    const z = Math.max(0, Math.min(TR_COLS.length - 1, prefs.zoom + d));
    setPref("zoom", z, [COLS_KEY, String(z)]);
  };
  const viewTools = (
    <ViewToolsView phone={phone}>
      {phone && (
        <>
          <FilterTool count={badge} open={sheet} onFilter={() => setSheet((o) => !o)} />
          <VtDivider />
        </>
      )}
      <ShapeZoomTools
        phone={phone}
        square={prefs.shape === "square"}
        onShape={() => setPref("shape", prefs.shape === "square" ? "rows" : "square", [SHAPE_KEY, prefs.shape === "square" ? "rows" : "square"])}
        onSmaller={() => zoomBy(-1)}
        onBigger={() => zoomBy(1)}
        atMin={prefs.zoom <= 0}
        atMax={prefs.zoom >= TR_COLS.length - 1}
      />
      <VtDivider />
      <SoundTool phone={phone} />
    </ViewToolsView>
  );
  // SL2: the Studio's phone has no floating tools — the filter sheet opens from the folder row
  const filterBtn = (
    <button type="button" className={`fd-ptool tr-pfilter${sheet ? " on" : ""}`} aria-label="Filter" aria-expanded={sheet} data-tool="filter" onClick={() => setSheet((o) => !o)}>
      <span className="v">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16 M7 12h10 M10 18h4" />
        </svg>
      </span>
      {badge > 0 && <span className="bdg">{badge}</span>}
    </button>
  );

  // ── the controls ──
  // while pages are missing (and nothing filters) the whole set's counts; else what the view shows
  // SV4: outputs in saves (rows), the files they show beside when they differ (savedView.countTextOf)
  const countShown = !entries
    ? ""
    : countTextOf({ paged: hasMore && !filtering && !!data, entriesShown: shown.length, rowsShown: outRowsShown, tilesShown: outItems.length, entryTotal: data?.entry_total ?? 0, outputTotal: data?.output_total ?? 0, outputsLoaded: (outputs ?? []).length });
  const countText = waiting ? SAVED_COPY.loading : unread > 0 ? `${countShown} · ${SAVED_COPY.notChecked(unread)}` : countShown;
  const meta = tree.folders ? SAVED_COPY.meta(tree.reels, tree.folderCount, tree.outputs) : "";
  // RV1: Recently saved is its own button, beside the menu; the menu reads "Sort" until a sort is picked (not "Saved
  // newest" beside "Recently saved"), and a sort picked there leaves it
  const recentBtn = (
    <button type="button" className={`tr-drop svd-recent${recent ? " on" : ""}`} aria-pressed={recent} title={SAVED_COPY.recentTip} data-control="recent" onClick={() => setUrl({ sort: recent ? "saved" : "recent" })}>
      {Glyph.clock(13)}
      <span className="l">{SAVED_COPY.recent}</span>
    </button>
  );
  const menuSort: SavedSort = recent ? "saved" : url.sort;
  const sortDrop = (
    <Drop label={menuSort === "saved" ? SAVED_COPY.sort : SAVED_SORT_WORD[menuSort]} chosen={menuSort !== "saved"} title={SAVED_SORT_TIP[menuSort]} control="sort">
      {(close) => (
        <>
          {SORTS.map((k) => (
            <MenuRow key={k} on={url.sort === k} label={SAVED_SORT_WORD[k]} title={SAVED_SORT_TIP[k]} data={k} onPick={() => (setUrl({ sort: k }), close())} />
          ))}
        </>
      )}
    </Drop>
  );
  const search = (ph: boolean) => (
    <label className={`tr-search${ph ? " ph" : ""}`} data-control="search">
      {Glyph.search(ph ? 16 : 13)}
      <input type="search" value={q} placeholder={url.folder ? SAVED_COPY.searchInside : SAVED_COPY.searchPlaceholder} title={SAVED_COPY.searchPlaceholder} aria-label={SAVED_COPY.search} spellCheck={false} autoComplete="off" onChange={(e) => setQ(e.target.value)} />
    </label>
  );
  // SL1: Kind (both kinds) and From (one kind) — the row's, the phone's sheet the same
  const kindSeg = (ph: boolean) => <Seg phone={ph} label={SAVED_COPY.kind} opts={KIND_OPTS.map((o) => ({ ...o, aria: o.key === "all" ? undefined : SAVED_COPY.kindTip }))} value={flt.kind ?? "all"} onPick={setKind} />;
  const fromSeg = (ph: boolean) => <Seg phone={ph} label={SAVED_COPY.from} opts={FROM_OPTS.map((o) => ({ ...o, aria: o.key === "all" ? undefined : SAVED_COPY.fromTip }))} value={flt.from ?? "all"} onPick={setFrom} />;
  // FL1: the popover's sections — the phone's sheet holds the same ones
  const [sideDraft, setSideDraft] = useState<SavedMore["by"]>("saved");
  const side = flt.who.length ? flt.by : sideDraft;
  const moreSections = (
    <>
      {peopleRows.length > 0 && (
        <PersonFilter
          sides={SAVED_COPY.filterPerson}
          side={side}
          onSide={(by) => {
            setSideDraft(by);
            if (flt.who.length) setMore({ by });
          }}
          people={peopleRows}
          value={flt.who[0] ?? null}
          onPick={(id) => {
            setSideDraft(side);
            setMore({ by: side, who: id ? [id] : [] });
          }}
        />
      )}
      {/* SL1: Photos / Videos moved to the row's Kind (both kinds); the two that keep one kind say so, and set From */}
      {ct.connected && <ChipFilter label={SAVED_COPY.filterCt} hint={SAVED_COPY.onlyOurs} opts={SAVED_COPY.filterCtOpts} value={flt.ct} onPick={(v) => setMore({ ct: v })} />}
      <ChipFilter label={SAVED_COPY.filterRemade} hint={`${SAVED_COPY.onlyTrending} — ${SAVED_COPY.filterRemadeHint.toLowerCase()}`} opts={SAVED_COPY.filterRemadeOpts} value={flt.remade} onPick={(remade) => setMore({ remade })}>
        {flt.remade && <InlinePick label={SAVED_COPY.filterWith} any={SAVED_COPY.filterAnyCharacter} rows={chars.map((c) => ({ key: c.id, label: c.name, avatar: c.avatar }))} value={withId} onPick={(id) => setMore({ with: id })} />}
      </ChipFilter>
      <DateFilter label={SAVED_COPY.filterDate} value={flt.when} onPick={(when) => setMore({ when })} />
    </>
  );
  // the set bar per the rule — Saved's verbs are icon buttons in the tools pill (their tooltips: panelModel PANEL_COPY); Remove is in words
  // RS1: Remove says so in words, and its hover where the selected items stay (only the save goes)
  const setRemoveSay = removeSayOf(allView, bar.rows.length, outSet.n);
  // CT2a: the selected outputs → Send to Content Tracker (each row = every file it shows; off with no output picked)
  const ctSet = ct.connected ? ct.targetsOfRows(outSel) : [];
  const ctTool = (ph: boolean) =>
    ct.connected && outSel.size > 0 ? <CtSendButton variant="tool" phone={ph} pill state={ct.markOf(ctSet)} busy={ct.busy} disabled={!ctSet.length} onSend={() => void ct.send(ctSet)} /> : null;
  const setBar = selOn && !phone && (
    <ActionSetBar
      n={total}
      hidden={bar.hidden + more.hidden}
      allN={bar.allN + more.allN}
      title={SAVED_COPY.setTitle(countWordsOf(shape), total, files)}
      onSelectAll={selectAll}
      onClear={clearSel}
      tools={
        <ToolsSaved n={total} files={files} downloadSay={SAVED_COPY.downloadTip} ids={setIdsText(bar.rows)} idsN={bar.rows.length} onMove={(a) => setMove(a)} onNote={setNote} onDownload={setDownload} busy={dl.busy} onRemove={() => void setRemove()} removeLabel={removeLabel} removeSay={setRemoveSay} compare={compareTool} ct={ctTool(false)} />
      }
      canDo={!embed && reelIds.length > 0}
      onDo={openSwap}
      doLabel={SWAP_DO.label}
      doTip={SWAP_DO.tip}
      onDone={endSelect}
    />
  );
  // CX1: the right-click menu's Copy / Put in the bar — a reel or post brought over as the Studio's Saved does (a whole
  // post: the slide on show), and Select mode's picks (reels and outputs, in the grid's order)
  const lbContent: LbContent = {
    barOf: (it) => {
      const e = byId.get(entryOfLbKey(it.key));
      return !e ? null : e.slide === null ? barOfItem(e.item, it.post?.index ?? 0) : barOfEntry(e);
    },
    // UA1: the output rows Select mode holds (the menu's Count N selected as …)
    pickedRows: () => (selOn && outSel.size ? [...outSel] : null),
    // SN1: the notes, for the menu's row
    notesOf: (it) => lbSaved.notesOf?.(entryOfLbKey(it.key)) ?? [],
    pickedNotes: () => (selOn ? pickedNotes() : null),
    onNoted: () => reload(),
    picked: () => {
      if (!selOn) return null;
      const es = bar.rows.flatMap((r) => byId.get(r.item.id) ?? []).flatMap((e) => {
        const b = barOfEntry(e);
        const m = entryMedia(e);
        return b ? [{ bar: b, still: m ? (m.kind === "video" ? m.poster_url || null : m.url) : null, label: e.item.author_handle }] : [];
      });
      const os = outItems.filter((it) => outSel.has(rowIdOf(it))).flatMap((it) => {
        const b = barOfOutput(it, SAVED_COPY.title);
        return b && it.url ? [{ bar: b, still: it.video ? posterUrlOf(it.url) : it.url, label: it.name }] : [];
      });
      return [...es, ...os];
    },
  };
  const lbOutContent: LbContent = { notesOf: (it) => lbOutSaved.notesOf?.(entryOfLbKey(it.key)) ?? [] };
  // SL2: the Studio's Select mode — the picked reels and outputs, in the grid's order, into its bar
  const putAll = embed?.putAll;
  const putPicked = () => {
    if (!putAll) return;
    const es = bar.rows.flatMap((r) => byId.get(r.item.id) ?? []);
    const os = outItems.filter((it) => outSel.has(rowIdOf(it)) && it.status === "done" && !!it.url);
    putAll(es, os);
    endSelect();
  };
  const putBtn = putAll && selOn && !phone && (
    <button type="button" className="tr-copyset sts-put" onClick={putPicked} data-put-all>
      {`Put ${total.toLocaleString("en-US")} in the bar`}
    </button>
  );

  // SU1: Upload — into the open folder (none open: the picker asks where); not while selecting, not in the Studio
  const uploadBtn = !embed && !selOn && !trashView && (
    <button type="button" className={phone ? "svd-upbtn ph" : "tr-addbtn svd-upbtn"} title={node ? UPLOAD_COPY.buttonTip : UPLOAD_COPY.buttonTipAll} aria-label={phone ? UPLOAD_COPY.button : undefined} onClick={upload.choose} data-saved-upload>
      <UploadGlyph size={phone ? 18 : 15} />
      {!phone && UPLOAD_COPY.button}
    </button>
  );
  const crumb = trashView ? [TRASH_COPY.trash] : node ? node.path.split(" / ") : allGenOn ? [SAVED_COPY.allGenerated] : [];
  const up = trashView || !!node || allGenOn;
  const row1 = (
    <>
      <nav className="svd-crumb" aria-label="Where">
        <button type="button" className={`t${up ? " up" : ""}`} onClick={() => up && goFolder(null)}>
          {SAVED_COPY.title}
        </button>
        {crumb.map((c, i) => (
          <span key={`${i}:${c}`} className="c">
            <span className="sl">/</span>
            <span className={i === crumb.length - 1 ? "h" : "p"}>{c}</span>
          </span>
        ))}
      </nav>
      <span className="tr-meta">{trashView ? (tree.trash.ready ? TRASH_COPY.meta(tree.trash.count) : "") : meta}</span>
      {trashView ? trash.setBar : setBar}
      {!trashView && putBtn}
      {uploadBtn}
    </>
  );
  const row2 = trashView ? (
    <>
      <span className="sp" />
      <Count text={trash.countText} />
    </>
  ) : (
    <>
      {kindSeg(false)}
      {fromSeg(false)}
      {recentBtn}
      {sortDrop}
      {search(false)}
      <FiltersButton count={popoverCount(flt)} onClear={clearPopover}>
        {moreSections}
      </FiltersButton>
      <span className="sp" />
      <Count text={countText} />
    </>
  );

  const cols = embed ? TR_COLS[TR_COLS_DEFAULT] : (TR_COLS[prefs.zoom] ?? TR_COLS[TR_COLS_DEFAULT]);
  const gridShape = embed ? "rows" : prefs.shape;
  const noFolders = !!tree.folders && tree.folders.length === 0;
  // SL1: the open folder's folders as cards (not while a filter or a search looks through everything inside), then what
  // sits in it itself; a card takes a drag as the pane's row does
  const kids = !trashView && node && !flat ? node.children : [];
  const cards = kids.length > 0 ? <FolderCards nodes={kids} tick={tick} onOpen={goFolder} onDrop={phone ? undefined : onDrop} files={!embed} /> : null;
  const inside =
    narrowing && node ? (
      <div className="svd-inside" data-saved-inside>
        <span>{SAVED_COPY.everyInside(node.name)}</span>
        <button type="button" onClick={clearFilters}>
          {FILTERS_COPY.clear}
        </button>
      </div>
    ) : recent && node && node.children.length > 0 ? (
      <div className="svd-inside" data-saved-inside>
        <span>{SAVED_COPY.recentInside(node.name)}</span>
      </div>
    ) : null;
  // a ranked view answered what its Type / Character / search leave: nothing left is not an empty folder
  const narrowed = !fromList && !!(url.type || url.character || url.q.trim());
  /** one shelf's grid of outputs (Generated, Imported, the uploads counted as Originals) — the same grid each time */
  const outShelf = (key: string, items: FeedItem[]) => (
    <FeedGrid
      sections={[{ key, title: "", facts: "", items }]}
      shape={gridShape}
      size={outSizeOf(prefs.zoom)}
      phone={phone}
      openKey={openKey}
      onOpen={setOpenKey}
      select={selOn}
      selectedRows={outSel}
      onToggle={onOutToggle}
      onHold={onOutHold}
      canPick={selectableItem}
      onPaint={embed && !selOn ? undefined : onOutPaint}
      onDragStart={phone || embed ? undefined : onOutDrag}
      ctMarks={ct.connected ? ct.marks : undefined}
      savedTags={outSavedTags}
      notes={outNotes}
      onSavedTag={onOutSavedTag}
      onUnsave={trashView ? undefined : onOutUnsave}
      unsaveWords={unsaveWords}
      wrapMedia={embed?.wrapOutput}
    />
  );
  /** the reels, posts and pictures saved from Trending (Recently saved: one grid a day) */
  const reelGrid = (rows: GridRow[]) => (
    <TrendingReels
      rows={rows}
      cols={cols}
      shape={gridShape}
      phone={phone}
      openKey={openKey ? entryOfLbKey(openKey) : null}
      select={selOn}
      selected={selected}
      onOpen={(id) => setOpenKey(lbKeyOfEntry(id))}
      onToggle={onToggle}
      onHold={holdSelect}
      // SL4 (the owner 12-16: "when we drag and drop it automatically turn on the selection mode"): in the Studio a
      // drag means "into the bar" — it paints only once Select mode is on (the Studio's Trending, ST1)
      onPaint={embed && !selOn ? undefined : paintPick}
      onDownload={(id) => {
        const r = rowById.get(id);
        void download(r?.post ?? id, r?.slide ?? 0, r ? (pinnedOf(r)?.url ?? null) : null);
      }}
      onDragStart={phone || embed ? undefined : onReelDrag}
      // OP3: tiles skip a redraw when only wrapMedia changes (sameTile) — the badges stay right only because `tiles`
      // is rebuilt each render (a new row object); memoize `tiles` here and the og badges freeze
      wrapMedia={ogWrap}
      onSavedTag={trashView ? undefined : onReelSavedTag}
      onUnsave={trashView ? undefined : onReelUnsave}
      unsaveWords={unsaveWords}
      ofm={tileFlag === "ofm" ? { now } : null}
      mix={tileFlag === "ofm" ? null : { now }}
    />
  );
  // RV1: Recently saved's days as drawn — down to where both lists are complete; a day still coming says no count
  const recentFloor = recent && hasMore ? recentFloorOf(data) : -Infinity;
  const recentDays = recent ? recentDaysOf(sinceFloor(recentItems, recentFloor)) : [];
  const gridOut = new Map(recent ? outGrid.map((it) => [it.key, it]) : []);
  const gridReel = new Map(recent ? tiles.map((t) => [t.id, t]) : []);
  const recentBody = recentDays.map((d) => {
    const older = isOlderDay(d.day, today);
    const rowsOf = (shelf: UploadClass) => new Set(d.blocks.flatMap((b) => (b.shelf === shelf ? b.items.flatMap((x) => (x.out ? rowIdOf(x.out) : [])) : []))).size;
    const [gen, imported, ups] = [rowsOf("generated"), rowsOf("imported"), rowsOf("original")];
    const reels = d.blocks.reduce((n, b) => n + b.items.filter((x) => x.reel).length, 0);
    const facts = [older ? "" : longDay(d.day, today), d.day <= recentFloor ? "" : SAVED_COPY.cardWords(gen + imported + ups + reels, gen + imported + ups, imported, ups)].filter(Boolean).join(" · ");
    return (
      <section key={d.day} className="svd-day" data-saved-day>
        <div className="fd-head">
          <span className="t">{older ? longDay(d.day, today) : dayLabel(d.day, today)}</span>
          {facts && <span className="f">{facts}</span>}
        </div>
        {d.blocks.map((b) => {
          const outs = b.items.flatMap((x) => (x.out ? (gridOut.get(x.out.key) ?? []) : []));
          const rows = b.items.flatMap((x) => (x.reel ? (gridReel.get(x.reel) ?? []) : []));
          return (
            <div key={b.shelf} className="svd-outs" data-day-shelf={b.shelf}>
              {outs.length > 0 && outShelf(`${d.day}:${b.shelf}`, outs)}
              {rows.length > 0 && reelGrid(rows)}
            </div>
          );
        })}
      </section>
    );
  });
  const shelves = (
    <>
      {/* SL1: under the cards, what sits in the folder itself */}
      {cards && node && (shown.length > 0 || outItems.length > 0) && (
        <div className="svd-hereh" data-saved-here>
          <span className="t">{SAVED_COPY.hereHead(node.name)}</span>
        </div>
      )}
      {/* SL6 (the owner 12-17) + UA1 (12-21): the shelves — what we made on top (Generated, with the uploads counted so),
          then the files uploaded still Imported, then what is there to copy (Originals: the uploads counted so, then the
          reels, posts and pictures saved from Trending); each says how many */}
      {genGrid.length > 0 && (
        <div className="svd-outs" data-saved-outputs data-shelf="generated">
          <div className="fd-head svd-outh">
            <span className="t" title={SAVED_COPY.genTip}>{SAVED_COPY.genHead}</span>{" "}
            <span className="f" title={genRows !== genGrid.length ? SAVED_COPY.filesTip : undefined}>{`· ${SAVED_COPY.outputsHeadN(genRows, genGrid.length)}`}</span>
          </div>
          {outShelf("generated", genGrid)}
        </div>
      )}
      {upGrid.length > 0 && (
        <div className="svd-outs" data-saved-uploads data-shelf="imported">
          <div className="fd-head svd-outh svd-imph">
            <span className="t" title={SAVED_COPY.importTip}>{SAVED_COPY.importHead}</span>{" "}
            <span className="f">{`· ${upRowsShown.toLocaleString("en-US")}`}</span>
          </div>
          {outShelf("imported", upGrid)}
        </div>
      )}
      {(origUpGrid.length > 0 || shown.length > 0) && (
        <div className="fd-head svd-outh svd-copyh" data-shelf="copy">
          <span className="t" title={SAVED_COPY.copyTip}>{SAVED_COPY.copyHead}</span>{" "}
          <span className="f">{`· ${(shown.length + origUpRows).toLocaleString("en-US")}`}</span>
        </div>
      )}
      {origUpGrid.length > 0 && (
        <div className="svd-outs" data-saved-up-originals>
          {outShelf("up-originals", origUpGrid)}
        </div>
      )}
      {shown.length > 0 && reelGrid(tiles)}
    </>
  );
  const body = trashView ? (
    trash.body
  ) : setup ? (
    <div className="tr-empty col" data-saved-setup>
      <b>{SAVED_COPY.setup}</b>
      <span>{SAVED_COPY.setupDetail}</span>
    </div>
  ) : waiting ? (
    <>
      {cards}
      <SavedWait cols={cols} square={gridShape === "square"} phone={phone} />
    </>
  ) : listError && !entries ? (
    <div className="tr-empty">
      <span>{listError}</span>
      <button type="button" onClick={reload}>
        Reload
      </button>
    </div>
  ) : noFolders && !narrowed && entries && !hasMore && entries.length === 0 && outputs?.length === 0 ? (
    <div className="svd-empty" data-saved-empty="none">
      <p>{SAVED_COPY.emptyAll}</p>
      <button
        type="button"
        className="svd-ol"
        onClick={() => {
          // the pane's own inline field (on the phone, inside the folder sheet)
          if (phone) setFolderSheet(true);
          setTimeout(() => document.querySelector<HTMLButtonElement>(".svd-tree [data-new-folder]")?.click(), phone ? 60 : 0);
        }}
        data-empty-new-folder
      >
        {Glyph.plus(13)}
        {SAVED_COPY.newFolderPlain}
      </button>
    </div>
  ) : entries && !hasMore && entries.length === 0 && outputs?.length === 0 && !narrowed ? (
    (cards ?? (
      <div className="tr-empty" data-saved-empty="folder">
        <span>{url.folder ? SAVED_COPY.emptyFolder : SAVED_COPY.emptyAll}</span>
      </div>
    ))
  ) : entries && !hasMore && shown.length === 0 && outItems.length === 0 ? (
    <>
      {inside}
      <NothingMatches text={unread > 0 ? SAVED_COPY.checking : undefined} onClear={clearFilters} />
    </>
  ) : entries ? (
    <>
      {cards}
      {inside}
      {recent ? recentBody : shelves}
      {ogBox.node}
      {/* the next page's sentinel: under everything (the shelves, and Recently saved's days, fill from the top as the pages come) */}
      {hasMore && sentinelEl}
    </>
  ) : null;

  const treePane = (
    <SavedTree
      tree={folders}
      reels={tree.reels + tree.outputs}
      selected={url.folder}
      open={openSet}
      onToggle={toggleOpen}
      onSelect={goFolder}
      edit={{ onCreate, onRename, onMoveFolder: (id, anchor) => setPicker({ mode: { kind: "folder", id }, anchor }), onDelete, onEmpty }}
      onDrop={onDrop}
      files={!embed}
      trash={tree.folders ? tree.trash : null}
      trashOn={trashView}
      onTrash={goTrash}
      generated={tree.folders ? { count: Math.max(0, tree.outputs - tree.imported - tree.upOriginals), on: allGenOn, onPick: goAllGenerated } : null}
    />
  );

  return (
    <div className="tr-root svd-root" data-select={selOn || (trashView && !!trash.phoneBar) ? "on" : undefined} data-trash={trashView ? "on" : undefined}>
      {phone ? (
        <div className="tr-sub svd-psub">
          <button type="button" className="svd-fbtn" onClick={() => setFolderSheet(true)} data-folder-button>
            {trashView ? Glyph.trash(16) : node ? (node.character_id ? Glyph.person(16) : Glyph.folder(16)) : Glyph.bookmark(15)}
            <span className="l">{trashView ? TRASH_COPY.trash : node ? node.name : SAVED_COPY.allSaved}</span>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          <span className="sp" />
          {embed && !trashView && filterBtn}
          {uploadBtn}
        </div>
      ) : (
        <div className="tr-heads">
          <div className="tr-h1">{row1}</div>
          <div className="tr-h2">{row2}</div>
        </div>
      )}
      {!phone && treePane}
      <div className="tr-scroll svd-scroll" ref={scrollerRef}>
        {phone && trashView ? (
          (trash.phoneSummary ?? <div className="tr-count">{trash.countText}</div>)
        ) : phone && selOn ? (
          <PhoneSelSummary bar={bar} onSelectAll={selectAll} onDone={endSelect} more={more} />
        ) : (
          phone && <div className="tr-count">{node ? `${node.path} · ${countText}` : meta}</div>
        )}
        {body}
      </div>
      {phone && folderSheet && (
        <Sheet title={SAVED_COPY.title} onClose={() => setFolderSheet(false)} tall>
          <div className="svd-psheet">{treePane}</div>
        </Sheet>
      )}
      {phone && sheet && (
        <FilterSheetFrame count={countText} onClose={() => setSheet(false)}>
          <SheetGroup label={SAVED_COPY.kind}>{kindSeg(true)}</SheetGroup>
          <SheetGroup label={SAVED_COPY.from}>{fromSeg(true)}</SheetGroup>
          <div className="flt ph">{moreSections}</div>
          <SheetGroup label={SAVED_COPY.sort}>
            <Chips filled data="sort" opts={[SORTS[0], "recent" as const, ...SORTS.slice(1)].map((k) => ({ key: k, label: SAVED_SORT_WORD[k] }))} on={(k) => k === url.sort} onPick={(k) => setUrl({ sort: k as SavedSort })} />
          </SheetGroup>
          <SheetGroup label={SAVED_COPY.search}>{search(true)}</SheetGroup>
          {(!!q.trim() || moreOn > 0) && (
            <div className="flt ph">
              <button type="button" className="flt-clear" onClick={clearFilters}>
                {FILTERS_COPY.clear}
              </button>
            </div>
          )}
        </FilterSheetFrame>
      )}
      {phone && trashView && trash.phoneBar}
      {phone && selOn && (
        <PhoneActionBar
          tools={
            <ToolsSaved phone n={total} files={files} downloadSay={SAVED_COPY.downloadTip} ids={setIdsText(bar.rows)} idsN={bar.rows.length} onMove={() => setMove(null)} onNote={setNote} onDownload={setDownload} busy={dl.busy} onRemove={() => void setRemove()} removeLabel={removeLabel} removeSay={setRemoveSay} compare={compareTool} ct={ctTool(true)} />
          }
          canDo={!embed && reelIds.length > 0}
          onDo={openSwap}
          doLabel={SWAP_DO.label}
          doTip={SWAP_DO.tip}
        />
      )}
      {noting && (
        <NoteEditor
          targets={noting.targets}
          anchor={noting.anchor}
          phone={phone}
          onClose={() => setNoting(null)}
          onSaved={(n, res) => {
            setNoting(null);
            toastNoted(n, res);
            reload();
          }}
        />
      )}
      {picker && (
        <SavePicker
          mode={picker.mode}
          anchor={picker.anchor}
          phone={phone}
          onClose={() => {
            pendingFiles.current = [];
            setPicker(null);
          }}
          onDone={(d) => {
            setPicker(null);
            if (picker.mode.kind === "upload") {
              // SU1: the folder picked for the files dropped where none was open
              const files = pendingFiles.current;
              pendingFiles.current = [];
              if (d.folder.id) void uploadToSaved(files, { id: d.folder.id, path: d.folder.path });
              return;
            }
            if (picker.mode.kind === "folder") toast({ kind: "ok", title: SAVED_COPY.movedTo(d.folder.path) });
            else {
              moveToast({ n: d.n, already: d.already ?? 0, folder: d.folder, back: d.back }, picker.notSent ?? 0);
              setPicks((p) => (p ? new Map() : p));
              setOutSel(NO_ROWS);
            }
            reload();
          }}
        />
      )}
      {dropAsk && (
        <SaveGuardDialog
          guard={dropAsk.guard}
          cancelTip={SAVE_GUARD_COPY.tipCancelDrop}
          onAnswer={(a) => {
            const { guard, items, to } = dropAsk;
            setDropAsk(null);
            if (a) void dropOn(a === "instead" && guard.instead ? guard.instead.folderId : to, items, true);
          }}
        />
      )}
      <Lightbox items={lbItems} openKey={selOn ? null : openKey} onOpen={setOpenKey} variant="trending" onDownload={(it) => download(it.post?.id ?? entryOfLbKey(it.key), it.post?.index ?? 0, pinnedUrlOfLb(it))} characterHint={lbHint} saved={lbSaved} actions={lbEntryAction} content={lbContent} back={embedded ? null : "saved"} />
      {/* the outputs' lightbox (the Feed's; one openKey — the keys never clash) */}
      <Lightbox items={outLb} openKey={selOn ? null : openKey} onOpen={setOpenKey} saved={lbOutSaved} actions={lbOutAction} content={lbOutContent} back={embedded ? null : "saved"} />
      {ct.ui}
      <SavedWhere anchor={whereAnchor} open={!!where} rows={whereRows} reading={!!where && !where.read} onOpen={goFolder} onClose={closeWhere} />
      {upload.overlay}
      {upload.chooser}
      {/* (the Studio's own HoverTips covers the embedded view) */}
      {!phone && !embed && <HoverTips />}
      {!embed && <SavedShell tools={viewTools} hideTabBar={hideTabBar} />}
      {comparing && compareItems.length > 0 && <CompareLightbox items={compareItems} onClose={() => setComparing(false)} kindOf={compareKindOf} />}
    </div>
  );
}
