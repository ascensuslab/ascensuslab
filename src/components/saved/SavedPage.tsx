"use client";

// The Saved tab (slice SV1, 2026-10-19 — opus5-changes/2026-10-19-saved/BRIEF.md §2; docs/SAVED.md). Daniel: "check all
// the stuff from the accounts and put them in specific folders … like a cloud storage on Realstagram". Built straight on
// Trending's patterns (no designer round — Daniel's call): the bands, the reels grid, the lightbox, Select mode.
// Desktop (1440 × 900, the page never scrolls — the grid and the pane scroll inside):
//   - header row 1 (top 48, 52): `Saved` (+ the open folder's path) · `{n} reels in {m} folders`; the set bar at the right
//   - header row 2 (top 100, 44, the hairline): Type (All ∣ Reels ∣ Carousels) · Character · Sort (Saved newest · Posted
//     newest · Length) · the search · … · Include subfolders (a folder open; remembered) · Sound · Select · the count
//   - left: the folder pane (SavedTree, 260); right: the grid (TrendingReels — hover sound, Done per character, the
//     lightbox as on Trending: Copy this reel…, Do manually, Download original, Open original, Copy id) — plus the Saved
//     rows in the lightbox (In: · Move to… · Remove from folder) and the set bar's Move to… · Remove beside Copy with… /
//     Copy ids. A tile dragged onto a folder row moves it (desktop, mouse).
// The URL: /saved?folder=<id>&type=&character=&sort=&q= (a filter rewrites it in place; a folder pushes).
// Phone (≤ 700 px): the shell's Feed · Trending · Saved switch; a 44 px second bar (the folder button → a sheet of the
// folders, Sound, Select); 2-up tiles; the filter as a tall sheet (the strip's Filter); Select's action bar = Clear ·
// Move · Remove · Copy….
// The tables missing (phase-bg) → "Saved is being set up".
// AR5 (2026-10-24): `Trash` last in the pane (useSavedTree's trash count) → /saved?folder=trash = Saved › Trash
// (TrashView.useTrashView): the outputs moved out of the Feed as the Feed's media tiles, always selectable, one verb —
// `Restore {n}` (header row 1's set bar; the phone's action bar). Row 2 keeps only the count there.
// VT2 (2026-10-25 — designer round 11 + Daniel's changes A and B; opus5-changes/2026-10-25-view-tools/BRIEF.md): shape ·
// − · + left the header — the floating control (ViewTools.tsx) carries shape · | · − · + · | · the sound (the app's ONE
// volume; Saved's Sound toggle and its pref are gone); the phone's corner: Filter (+ its badge) · | · Rows/Squares · | ·
// the sound (the 2-up grid crops to 1:1 with Squares). NO Select button (change A): a reel's hover box (or the hold)
// enters the mode; Done (the set bar's right end / the phone's summary line), Esc, or the desktop's Clear leave it.
// HS1 (2026-10-25): a 450 ms press and hold on a reel enters Select mode with it picked (src/lib/ui/useHold.ts — Trending's
// rule: a reel, not a carousel); in the mode a hold is a click (a toggle). Saved › Trash: FeedGrid's own (a hold picks).
// SP1 (2026-10-25 — opus5-changes/2026-10-25-select-paint/BRIEF.md): a mouse press on a reel that moves past 8 px PAINTS
// (TrendingReels / useHold usePaint — the first reel takes the opposite of its state, outside the mode the mode on with
// it; every reel entered the same; before the hold's 450 ms that press is a paint, not a drag onto a folder — held first,
// the drag carries it as before). The empty set leaves the mode (useHold selectModeOn): unpicking the last reel (a click,
// a paint, Clear — the phone's too — Remove, Move to… or the Copy sheet's last ×) ends it at once. Trash (always
// selecting) paints too and has nothing to leave.
// DL1 (2026-10-27 — docs/HAIRLINE_2026-10.md §12): the set bar's third verb `Download` (the phone: the icon) — the
// picked reels' stored copies on our storage as a zip (useDownloadSet("saved"); one file directly; a reel still at the
// agency left out); the Trash's `Download {n}` beside Restore (TrashView). Select mode stays on.
// SO1 (2026-10-28 — opus5-changes/2026-10-28-save-outputs/BRIEF.md §D; Daniel: "also there should be a way to manually
// save stuff to any saved folder from lightbox"): a folder (and All saved) lists its reels as before, then its OUTPUTS —
// the user's own generations saved there (pointers; none in Trash) — as a second block: the heading `Outputs · {n}` and
// the Feed's grid (FeedGrid over feedItemsOf, as Saved › Trash draws them; the floating control's shape, the size from
// the reels' columns). ONE Select mode over both blocks (`picks` the reels, `outSel` the output rows; the mode = either
// non-empty): the hover box / the hold / the paint on an output as on the Feed; the set bar counts both; Move to… /
// Remove per pointer kind; Download = the reels' zip run, then the outputs' (two runs, one busy state). The outputs open
// in a second Lightbox (variant "feed", saved: target "output" — In: · Move to… · Remove); one `openKey` decides (a
// reel's key is its trending id, an output's `<uuid>#n`). The counts: the pane and the header's meta both kinds; the
// grid's line `{r} reels · {o} outputs`; Type gains Outputs. Drag an output onto a folder: not built (Move to… does it).
// PI1 (2026-10-28 — opus5-changes/2026-10-28-saved-pictures/BRIEF.md §D; Daniel: "images must be able to do anything by
// themselves … like they are a separate entity"): an entry may be ONE PICTURE of a post (SavedEntry.slide). Every entry is
// a row whose `item.id` is the ENTRY's id (`EntryRow` — a picture: `<id>#<n>`, 1-based), so the picks, the set bar (Copy
// ids too), Move to… / Remove (that pointer), Download (`<id>#<n>` → that one file; a post's id → all of them) and the drag
// onto a folder all carry it as is; `post` / `slide` keep the post and the picture. A picture's tile shows media[slide]
// with the corner `{slide + 1}/{N}` (a video slide plays on hover as a reel does); its lightbox item is that one slide
// (trendingModel.lbItemsOfEntry — keyed "pic:<id>#<n>" so the whole post's walk and its picture never share a key; the Info
// rows lead with "Picture 2 of 7 in the post"). Select takes reels, whole posts and pictures (savedPick — the Copy sheet
// and its price still take the reels only). A picture counts as one entry everywhere (`{n} reels`, the pane, the meta).
// TM1 (2026-11-04 — docs/TEAM.md): in TEAM MODE (useTeam().mode — ≥ 2 people on the account) an opened item says who saved
// it — never the tile (Daniel, 2026-11-04): the lightbox's meta line "<folder> · Saved by Daniel · 4 Nov" (the newest save's
// person and day; reels and outputs alike) and the Saved rows' `Saved by | Daniel · 4 Nov` under In:; an individual account
// looks exactly as before.
// SR3 (Studio round 11, 2026-10-31 — CHANGES §4, RULE-actions.md; BRIEF decisions 7 + 8): the set bar follows the rule —
// the selection pill · the tools pill (TrendingSelect ToolsSaved: Move to a collection · Download n originals · Copy n
// ids · Remove n from this collection / from Saved) · the black `Do in the Studio` · Done; the phone: PhoneActionBar (Move ·
// Download · Remove + Do in the Studio). `Do in the Studio` opens the Studio panel (trending/panel/StudioPanel, src
// "saved"): a reel goes to Wan 3.0, a picture to Image, a whole post to Carousel, an output nowhere (it is left out); the
// set's Copy sheet, its price and the Queued toast are retired here (decision 8). The lightbox's one-reel Copy sheet stays.
// LT1 (2026-11-04 — opus5-changes/2026-11-04-load-time/BRIEF.md; Daniel: "when I go to saved … it should be instant"): the
// list comes in PAGES of LIST_PAGE (60) in the default order — the server reads only that page's items. The next page
// loads when the grid's end comes into view (an IntersectionObserver on a 1 px sentinel in the scroller, 800 px ahead; one
// read at a time; a page joins only where the loaded ones end — appendSavedPage). A filter, a sort or Select all needs
// every entry: the rest loads first (pages of LIST_MAX), then the page's own filter / sort / pick runs as before. A write's
// re-read keeps the loaded window (up to LIST_MAX) so the grid does not shrink under the reader. The count reads the
// whole set's while pages are missing.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Lightbox from "@/components/lightbox/Lightbox";
import { toast } from "@/components/ui/feedback";
import { downloadUrl } from "@/lib/download";
import { useIsPhone } from "@/lib/useIsPhone";
import { FilterTool, ShapeZoomTools, SoundTool, ViewToolsView, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import Sheet from "@/components/shell/Sheet";
import type { TrendingCopiedFile } from "@/lib/trending/types";
import { clearInputs } from "@/components/trending/copy/useCopyData";
import { ActionSetBar, PhoneActionBar, PhoneSelSummary, ToolsSaved } from "@/components/trending/TrendingSelect";
import StudioPanel from "@/components/trending/panel/StudioPanel";
import { PANEL_COPY, countWordsOf, setShapeOf } from "@/components/trending/panel/panelModel";
import TrendingReels, { type GridRow } from "@/components/trending/TrendingReels";
import { CharacterChips, CharacterDrop, Count, Drop, FilterSheetFrame, MenuRow, Seg, SheetGroup } from "@/components/trending/TrendingFilter";
import { useDoneMarks, useOurCharacters } from "@/components/trending/useTrendingContext";
import { useProfiles } from "@/components/trending/TrendingProfiles";
import { TR_COLS, TR_COLS_DEFAULT, entryOfLbKey, lbItemsOfEntry, lbKeyOfEntry, reelRowsOf, selectAllOf, selectable, setBarOf, setIdsText, setPickOf, shortName, tileOf, toggleOf, type OurCharacter, type ReelRow } from "@/components/trending/trendingModel";
import { selectModeOn } from "@/lib/ui/useHold";
import { LIST_MAX, LIST_PAGE, SAVED_COPY, appendSavedPage, entryIdOf, filterEntries, findNode, readSavedUrl, savedSearch, sortEntries, type SavedEntry, type SavedSort, type SavedUrl } from "@/lib/saved/model";
import { ancestorsOf } from "@/components/saved/savedView";
import SavedTree, { DRAG_TYPE } from "@/components/saved/SavedTree";
import SavePicker, { Glyph, type PickerMode } from "@/components/saved/SavePicker";
import type { LbSaved } from "@/components/saved/SaveRows";
import { useTrashView } from "@/components/saved/TrashView";
import { useDownloadSet } from "@/components/feed/useDownloadSet";
import { TRASH_COPY } from "@/lib/saved/trashModel";
import FeedGrid from "@/components/feed/FeedGrid";
import { feedItemsOf, feedSelOf, lightboxItemsOf, rowIdOf, selectAllRows, selectableItem, setRow, toggleRow, type FeedItem, type FeedRuns } from "@/components/feed/feedItems";
import { mergeRows } from "@/lib/jobs";
import { saverName, saverRowOf, savedMetaOf } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { filterOutputs, sortOutputs, type SavedOutput } from "@/lib/saved/model";
import type { SetMore } from "@/components/trending/TrendingSelect";
import {
  createSavedFolder,
  deleteSavedFolder,
  moveSavedItems,
  readSavedList,
  renameSavedFolder,
  saveToFolder,
  unsaveItems,
  useSavedTree,
  type ListAnswer,
} from "@/components/saved/useSaved";
import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/trending/trending.css";
import "@/components/trending/panel/panel.css";
import "@/components/library/library.css";
import "@/components/saved/saved.css";

// Trending's grid preferences (one grid, one choice): the shape, the size (VT2: the sound is the app's — volume.ts)
const SHAPE_KEY = "rs.trending.shape";
const COLS_KEY = "rs.trending.cols";
const SUB_KEY = "rs.saved.subfolders";
const OPEN_KEY = "rs.saved.open";
const keep = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // not kept (a private window)
  }
};
type Prefs = { shape: "rows" | "square"; zoom: number; sub: boolean };
const NONE: ReadonlySet<string> = new Set();
// SO1: the outputs' grid reads no runs (each output its own), and starts with no row picked
const NO_RUNS: FeedRuns = new Map();
const NO_ROWS: ReadonlySet<string> = new Set();
/** SO1: the outputs' FeedGrid size (0–4) from the reels' columns (TR_COLS 9 · 8 · 7 · 6 · 5 · 4): the default 6 → the
 *  Feed's default 2 */
const outSizeOf = (zoom: number) => Math.max(0, Math.min(4, zoom - 1));

const TYPE_OPTS = [
  { key: "all", label: "All" },
  { key: "reel", label: "Reels" },
  { key: "carousel", label: "Carousels" },
  { key: "output", label: SAVED_COPY.typeOutputs },
];
type TypeKey = "reel" | "carousel" | "output";
const SORT_LABEL: Record<SavedSort, string> = { saved: SAVED_COPY.sortSaved, posted: SAVED_COPY.sortPosted, length: SAVED_COPY.sortLength };

type ListState = { key: string; data: ListAnswer | null; error: string | null; setup: boolean };
/** PI1: one Saved entry as a row — `item.id` = the ENTRY's id (a picture `<id>#<n>`; every set verb and route takes it),
 *  `post` = the post's / reel's own id, `slide` = the picture (0-based; null = the whole post / a reel) */
type EntryRow = ReelRow & { post: string; slide: number | null };
/** PI1: what Saved's Select takes — a reel with its video (Trending's rule), a whole post, a picture saved by itself (each
 *  with its file); SR3: the Studio panel sends the reels to Wan 3.0, a picture to Image, a post to Carousel */
const savedPick = (r: ReelRow): boolean => {
  const slide = (r as Partial<EntryRow>).slide ?? null;
  if (slide !== null) return !!r.item.media[slide]?.url;
  return selectable(r) || (r.item.type === "carousel" && r.item.media.some((m) => !!m.url));
};

/** SO1: the outputs' tiles in the order of `list` (a row's outputs together, by their index) — the Feed's model over the
 *  saved rows (as Saved › Trash) */
function tilesOf(list: readonly SavedOutput[]): FeedItem[] {
  const order = new Map(list.map((o, i) => [o.row.id, i]));
  return [...feedItemsOf(mergeRows([], list.map((o) => o.row)), NO_RUNS)].sort((a, b) => (order.get(rowIdOf(a)) ?? 0) - (order.get(rowIdOf(b)) ?? 0) || a.k - b.k);
}

export default function SavedPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const qs = params.toString();
  const phone = useIsPhone();
  const url = useMemo(() => readSavedUrl(new URLSearchParams(qs)), [qs]);

  const [prefs, setPrefs] = useState<Prefs>({ shape: "rows", zoom: TR_COLS_DEFAULT, sub: false });
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const z = Number(localStorage.getItem(COLS_KEY) ?? NaN);
        setPrefs({
          shape: localStorage.getItem(SHAPE_KEY) === "square" ? "square" : "rows",
          zoom: Number.isInteger(z) && z >= 0 && z < TR_COLS.length ? z : TR_COLS_DEFAULT,
          sub: localStorage.getItem(SUB_KEY) === "on",
        });
        const o = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "[]") as unknown;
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

  // ── Saved › Trash (AR5) ──
  const trashView = !!url.trash;
  const trash = useTrashView({ on: trashView, phone, shape: prefs.shape });

  // ── the data ──
  const tree = useSavedTree();
  const folders = useMemo(() => tree.folders ?? [], [tree.folders]);
  const node = findNode(folders, url.folder);
  const sub = !!url.folder && prefs.sub;
  const listKey = `${url.folder ?? ""}|${sub ? 1 : 0}`;
  const [list, setList] = useState<ListState>({ key: "", data: null, error: null, setup: false });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  // LT1: the window loaded so far — a re-read (a write's reload) keeps it, up to LIST_MAX; a new folder starts at a page
  const loaded = useRef<{ key: string; n: number }>({ key: "", n: 0 });
  useEffect(() => {
    loaded.current = { key: list.key, n: list.data ? list.data.offset + list.data.limit : 0 };
  }, [list]);
  useEffect(() => {
    if (trashView) return; // Saved › Trash reads its own (TrashView)
    let on = true;
    const keep = loaded.current.key === listKey ? loaded.current.n : 0;
    readSavedList(url.folder, sub, { limit: Math.min(LIST_MAX, Math.max(LIST_PAGE, keep)) })
      .then((data) => on && setList({ key: listKey, data, error: null, setup: false }))
      .catch((e: unknown) => {
        if (!on) return;
        const setup = !!(e as { setup?: boolean }).setup;
        setList((l) => ({ key: listKey, data: l.key === listKey ? l.data : null, error: setup ? null : e instanceof Error ? e.message : String(e), setup }));
      });
    return () => {
      on = false;
    };
  }, [url.folder, sub, listKey, tick, trashView]);
  const data = list.key === listKey ? list.data : null;
  const entries: SavedEntry[] | null = data?.entries ?? null;
  // TM1: who saved it — team mode only (useTeam().mode: ≥ 2 people), shown once the item is opened (never on a tile); the
  // names = the seed's live people + the answer's `people` (removed ones too — what they saved stays signed)
  const team = useTeam();
  const answerPeople = (data as { people?: Record<string, string> } | null)?.people;
  const people = useMemo(() => ({ ...Object.fromEntries(team.people.map((p) => [p.id, p.name])), ...(answerPeople ?? {}) }), [team.people, answerPeople]);
  const saverOf = (s: { saved_by?: string | null } | undefined): string | null => saverName(team.mode, s?.saved_by, people);
  /** the lightbox's meta line: the folder line + " · Saved by Daniel · 4 Nov" (team mode; else the line as it was) */
  const metaOf = (sub: string | null, s: { saved_by?: string | null; saved_at?: string } | undefined): string | null => savedMetaOf(sub, saverOf(s), s?.saved_at);
  // LT1: more pages to read (either list); `reelsMore` = the reels' own list goes on (the sentinel sits under the reels)
  const hasMore = !!data?.has_more;
  const reelsMore = !!data && data.offset + data.limit < data.entry_total;
  // SO1: the folder's own outputs (none in Trash — the server leaves them out)
  const outputs: SavedOutput[] | null = useMemo(() => (list.key === listKey && list.data ? (list.data.outputs ?? []) : null), [list, listKey]);
  const setup = tree.setup || list.setup;

  // the folder's branch opens by itself (the URL's folder, or one picked in a sheet)
  const openSet: ReadonlySet<string> = useMemo(() => new Set([...open, ...ancestorsOf(folders, url.folder)]), [open, folders, url.folder]);
  const toggleOpen = (id: string) => {
    const n = new Set(openSet);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setOpen(n);
    keep(OPEN_KEY, JSON.stringify([...n]));
  };

  const chars = useOurCharacters();
  const marks = useDoneMarks();
  const prof = useProfiles(true);
  const charOf = useCallback((id: string | null): OurCharacter | null => (id ? (chars.find((c) => c.id === id) ?? null) : null), [chars]);
  const char = charOf(url.character);

  // the posts / reels once each (PI1: a post and its picture share one)
  const items = useMemo(() => [...new Map((entries ?? []).map((e) => [e.item.id, e.item])).values()], [entries]);
  // PI1: the entries by their id (`<id>` / `<id>#<n>`)
  const byId = useMemo(() => new Map((entries ?? []).map((e) => [entryIdOf(e), e])), [entries]);
  // one row per entry; a reel's For = the character it was saved for, else its own mapped one (Trending's rule)
  const rows: EntryRow[] = useMemo(() => {
    const base = new Map(reelRowsOf(items, chars, prof.profiles, marks).map((r) => [r.item.id, r]));
    return (entries ?? []).flatMap((e) => {
      const r = base.get(e.item.id);
      if (!r) return [];
      const c = e.saves[0]?.character_id ?? null;
      const sc = c ? chars.find((x) => x.id === c) : null;
      const id = entryIdOf(e);
      return [{ ...r, ...(sc ? { character: sc } : {}), item: id === r.item.id ? r.item : { ...r.item, id }, post: r.item.id, slide: e.slide }];
    });
  }, [entries, items, chars, prof.profiles, marks]);
  const rowById = useMemo(() => new Map(rows.map((r) => [r.item.id, r])), [rows]);
  const shownEntries = useMemo(() => (entries ? sortEntries(filterEntries(entries, url), url.sort) : []), [entries, url]);
  const shown: EntryRow[] = shownEntries.map((e) => rowById.get(entryIdOf(e))).filter((r): r is EntryRow => !!r);

  // ── SO1: the outputs (the Feed's tiles, in the view's sort) ──
  const charNames = useMemo(() => new Map(chars.map((c) => [c.id, c.name])), [chars]);
  const outByRow = useMemo(() => new Map((outputs ?? []).map((o) => [o.row.id, o])), [outputs]);
  const shownOutputs = useMemo(() => (outputs ? sortOutputs(filterOutputs(outputs, url, charNames), url.sort) : []), [outputs, url, charNames]);
  const outItems = useMemo(() => tilesOf(shownOutputs), [shownOutputs]);
  const outAll = useMemo(() => tilesOf(outputs ?? []), [outputs]);

  // ── Select mode (Trending's) ──
  const [picks, setPicks] = useState<ReadonlyMap<string, ReelRow> | null>(null);
  // SO1: the output rows picked (one Select mode with the reels': the mode = either set non-empty)
  const [outSel, setOutSel] = useState<ReadonlySet<string>>(NO_ROWS);
  // SP1: the empty set leaves the mode
  const selOn = selectModeOn(picks) || selectModeOn(outSel);
  const outSet = feedSelOf(outSel, outAll, outItems, selectableItem);
  const more: SetMore = { n: outSet.n, hidden: outSet.hidden, allN: outSet.allN };
  const selected: ReadonlySet<string> = picks ? new Set(picks.keys()) : NONE;
  // SR3: the Studio panel (open / collapsed — null = not opened yet); it replaces the set's Copy sheet
  const [panel, setPanel] = useState<"open" | "collapsed" | null>(null);
  const panelOpen = selOn && panel === "open";
  const bar = setBarOf(selected, picks ? [...rows, ...[...picks.values()].filter((r) => !rowById.has(r.item.id))] : [], shown, savedPick);
  /** the whole set: the reels + the outputs (SO1) */
  const total = bar.rows.length + outSet.n;
  /** SR3: what the Studio takes of the set (a reel, a post, a picture — an output is left out) */
  const shape = setShapeOf(bar.rows as EntryRow[], outSet.n);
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
  // HS1: a hold on a reel — the mode on, that reel picked (false: not taken, the release clicks as usual)
  const holdSelect = (id: string) => {
    const r = rowById.get(id);
    if (!r || !savedPick(r)) return false;
    setOpenKey(null);
    // SP1: a set emptied by a click / a paint left the mode with the panel's state as it was — a new set starts shut (SR3)
    setPanel(null);
    setPicks(new Map([[id, r]]));
  };
  // SP1: a paint over a reel — set in or out (the mode is on: the paint's first reel went through the hold's own action;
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
    // SO1: every finished output the filters leave
    setOutSel((s) => selectAllRows(s, outItems, selectableItem));
  };
  // LT1: Select all takes every entry — with pages still to read the rest loads first (the effect under the paging picks
  // once it is in); a second press while it loads asks again
  const [allPending, setAllPending] = useState(false);
  const selectAll = () => {
    if (!hasMore) return selectLoaded();
    setAllPending(true);
    fetchPage(LIST_MAX);
  };
  // SO1: the outputs' Select mode (the Feed's rules: a finished output picks its ROW)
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
  // Clear empties the set — and the empty set leaves the mode (SP1: the phone's Clear too; the set's inputs go with it)
  const clearSel = endSelect;
  // SR3: Esc collapses the Studio panel to its bar (its picks stay — H4's store); the folder picker takes its own Esc first
  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[data-save-picker]")) setPanel("collapsed");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelOpen]);
  useHideTabBar(phone && (selOn || (trashView && !!trash.phoneBar)));

  // ── the pointers in this view: a reel's / an output's save(s) in scope → the move groups / the remove ──
  /** the move groups of these reels and output rows: each leaves the folder it sits in here (its newest save in scope) */
  const groupsOf = (ids: readonly string[], outRows: readonly string[] = []): { from: string; ids: string[]; outputs: string[] }[] => {
    const g = new Map<string, { ids: string[]; outputs: string[] }>();
    const at = (f: string) => g.get(f) ?? (g.set(f, { ids: [], outputs: [] }), g.get(f)!);
    for (const id of ids) {
      const s = byId.get(id)?.saves[0];
      if (s) at(s.folder_id).ids.push(id);
    }
    for (const r of outRows) {
      const s = outByRow.get(r)?.saves[0];
      if (s) at(s.folder_id).outputs.push(r);
    }
    return [...g.entries()].map(([from, v]) => ({ from, ...v }));
  };
  const allView = !url.folder;
  const removeLabel = allView ? SAVED_COPY.removeFromSaved : SAVED_COPY.removeFromFolder;
  /** Remove: in a folder, the saves of this view (the folder's, and its subfolders' with the toggle on); under All saved,
   *  every folder's (the reel leaves Saved) — the pointers only */
  const removeIds = async (ids: readonly string[], outRows: readonly string[] = []) => {
    if (allView) await unsaveItems(null, ids, outRows);
    else {
      const g = new Map<string, { ids: string[]; outs: string[] }>();
      const at = (f: string) => g.get(f) ?? (g.set(f, { ids: [], outs: [] }), g.get(f)!);
      for (const id of ids) for (const s of byId.get(id)?.saves ?? []) at(s.folder_id).ids.push(id);
      for (const r of outRows) for (const s of outByRow.get(r)?.saves ?? []) at(s.folder_id).outs.push(r);
      for (const [f, v] of g) await unsaveItems(f, v.ids, v.outs);
    }
  };
  // the lightbox steps to the neighbour when its reel (SO1: or its output; PI1: or its picture) leaves the view (a move /
  // a remove) — `id` = the entry's id (an output: its row id); a key belongs to it by entryOfLbKey
  const stepAway = (id: string) => {
    const mine = (k: string) => entryOfLbKey(k) === id;
    const keys = (outLb.some((x) => mine(x.key)) ? outLb : lbItems).map((x) => x.key);
    const i = keys.findIndex(mine);
    const next = keys.slice(i + 1).find((k) => !mine(k)) ?? keys.slice(0, Math.max(0, i)).reverse().find((k) => !mine(k)) ?? null;
    setOpenKey(next);
  };
  const lbSaved: LbSaved = {
    onSaved: () => reload(),
    inOf: (id) => {
      const e = byId.get(id);
      const s = e?.saves[0];
      if (!s) return null;
      return { folderId: s.folder_id, path: e!.saves.length > 1 ? `${s.folder} · +${e!.saves.length - 1}` : s.folder };
    },
    byOf: (id) => {
      const s = byId.get(id)?.saves[0];
      return saverRowOf(saverOf(s), s?.saved_at);
    },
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
  // SO1: the outputs' lightbox — the same rows on the output's ROW (its id)
  const lbOutSaved: LbSaved = {
    target: "output",
    onSaved: () => reload(),
    inOf: (rowId) => {
      const o = outByRow.get(rowId);
      const s = o?.saves[0];
      if (!o || !s) return null;
      return { folderId: s.folder_id, path: o.saves.length > 1 ? `${s.folder} · +${o.saves.length - 1}` : s.folder };
    },
    byOf: (rowId) => {
      const s = outByRow.get(rowId)?.saves[0];
      return saverRowOf(saverOf(s), s?.saved_at);
    },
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
  const [picker, setPicker] = useState<{ mode: PickerMode; anchor: DOMRect | null } | null>(null);
  // VT2: Esc leaves the mode (the Studio panel and the folder picker take their own Esc first)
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
  // DL1: Download — the picked reels' files; SO1: then the picked outputs' rows (a second run — one busy state over both)
  const dlReels = useDownloadSet("saved");
  const dlOut = useDownloadSet("rows");
  const dl = { busy: dlReels.busy || dlOut.busy, download: dlReels.download };
  const setDownload = () =>
    void (async () => {
      if (bar.rows.length) await dl.download(bar.rows.map((r) => r.item.id));
      if (outSet.rows.length) await dlOut.download(outSet.rows);
    })();
  const setMove = (anchor: DOMRect | null) => setPicker({ mode: { kind: "move", groups: groupsOf(bar.rows.map((r) => r.item.id), outSet.rows) }, anchor });
  const setRemove = async () => {
    const ids = bar.rows.map((r) => r.item.id);
    const n = total;
    try {
      await removeIds(ids, outSet.rows);
      toast({ kind: "ok", title: SAVED_COPY.removed(n) });
      setPicks(new Map());
      setOutSel(NO_ROWS);
      reload();
    } catch (e) {
      toast({ kind: "err", title: SAVED_COPY.remove, detail: e instanceof Error ? e.message : String(e) });
    }
  };

  // ── the URL ──
  const to = (q: string) => `${pathname}${q ? `?${q}` : ""}`;
  const [qDraft, setQDraft] = useState<string | null>(null);
  const q = qDraft ?? url.q;
  const setUrl = (patch: Partial<SavedUrl>) => {
    setOpenKey(null);
    window.history.replaceState(null, "", to(savedSearch({ ...url, q, ...patch })));
  };
  const setQ = (v: string) => {
    setQDraft(v);
    window.history.replaceState(null, "", to(savedSearch({ ...url, q: v })));
  };
  const goFolder = (id: string | null) => {
    setOpenKey(null);
    endSelect();
    setFolderSheet(false);
    router.push(to(savedSearch({ ...url, q, folder: id, trash: false })), { scroll: false });
  };
  /** AR5: Saved › Trash */
  const goTrash = () => {
    setOpenKey(null);
    endSelect();
    setFolderSheet(false);
    router.push(to(savedSearch({ ...url, q, folder: null, trash: true })), { scroll: false });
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
      return e instanceof Error ? e.message : String(e);
    }
  };
  // a tile dropped on a folder row: moved there from where it sits here (All saved: saved there too)
  const dragIds = useRef<string[]>([]);
  const onDragStart = (id: string, e: React.DragEvent<HTMLDivElement>) => {
    const ids = selOn && selected.has(id) ? [...selected] : [id];
    dragIds.current = ids;
    e.dataTransfer.setData(DRAG_TYPE, ids.join("\n"));
    e.dataTransfer.setData("text/plain", ids.join("\n"));
    e.dataTransfer.effectAllowed = "move";
  };
  const onDrop = async (folderId: string, e: React.DragEvent) => {
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    const ids = raw ? raw.split("\n").filter(Boolean) : dragIds.current;
    if (!ids.length) return;
    try {
      let path = findNode(folders, folderId)?.path ?? "";
      if (allView) {
        const r = await saveToFolder(folderId, ids, byId.get(ids[0])?.saves[0]?.character_id ?? null);
        path = r.folder.path;
        toast({ kind: "ok", title: SAVED_COPY.savedTo(path) });
      } else {
        for (const g of groupsOf(ids)) if (g.from !== folderId) path = (await moveSavedItems(g.from, folderId, g.ids)).folder.path;
        toast({ kind: "ok", title: SAVED_COPY.movedTo(path) });
      }
      reload();
    } catch (err) {
      toast({ kind: "err", title: SAVED_COPY.moveTo, detail: err instanceof Error ? err.message : String(err) });
    }
  };

  // ── the tiles and the lightbox ──
  // PI1: a picture's tile = its own file (media[slide]) and its corner `{slide + 1}/{N}`; Select takes every entry (savedPick)
  const tiles: GridRow[] = shown.map((r) => {
    const m = r.item.media[r.slide ?? 0];
    return {
      id: r.item.id,
      t: { ...tileOf(r, char, chars, { phone, slide: r.slide }), saved: 0 },
      media: m ? { kind: m.kind, url: m.url, poster_url: m.poster_url } : null,
      pick: savedPick(r),
    };
  });
  const lbItems = shown
    .filter((r) => r.item.media[r.slide ?? 0]?.url)
    .flatMap((r) => {
      const s0 = byId.get(r.item.id)?.saves[0];
      const where = s0?.folder ?? null;
      const n = r.item.type === "carousel" ? r.item.media.length : 1;
      // the items carry the post's own id (`post`, Do manually, Save to…); a picture's id = its address (lbItemsOfEntry)
      const real = r.slide === null ? r : { ...r, item: { ...r.item, id: r.post } };
      return lbItemsOfEntry(real, r.slide).map((x) => {
        const i = x.post?.index ?? 0;
        // TM1: + " · Saved by Daniel · 4 Nov" in team mode (metaOf; the line exactly as before otherwise)
        const sub = metaOf(where ? (n > 1 ? `${where} · ${i + 1}/${n}` : where) : null, s0);
        return sub ? { ...x, sub } : x;
      });
    });
  const openEntry = openKey ? byId.get(entryOfLbKey(openKey)) : undefined;
  const lbHint = openEntry?.saves[0]?.character_id ?? char?.id ?? null;
  // SO1: the outputs' walk (the finished ones, in the block's order), each with its folder as the second line
  const outLb = lightboxItemsOf(outItems.filter((it) => it.status === "done" && it.url), outItems).map((x) => {
    const s0 = outByRow.get(x.key.split("#")[0])?.saves[0];
    // TM1: the folder + " · Saved by Daniel · 4 Nov" in team mode (metaOf)
    const sub = metaOf(s0?.folder ?? null, s0);
    return sub ? { ...x, sub } : x;
  });
  // Download original: the post's picture on show (PI1: a picture entry's own; a reel / the tile's button its first)
  const download = useCallback(async (id: string, index = 0) => {
    try {
      const res = await fetch("/api/trending/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, media: [index] }) });
      const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedFile[]; error?: unknown } | null;
      const f = d?.files?.[0];
      if (!res.ok || !f?.url) throw new Error(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`);
      await downloadUrl(f.url);
    } catch (e) {
      toast({ title: "Not downloaded", detail: e instanceof Error ? e.message : String(e) });
    }
  }, []);
  const scroller = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!openKey) return;
    // a reel's tile by its entry's id (PI1: a picture's `<id>#<n>`); SO1: an output's by its key
    (scroller.current?.querySelector(`.tr-tile[data-id="${CSS.escape(entryOfLbKey(openKey))}"]`) ?? scroller.current?.querySelector(`.fd-tile[data-key="${CSS.escape(openKey)}"]`))?.scrollIntoView({ block: "nearest" });
  }, [openKey]);

  // ── LT1: the pages ──
  // the next page: the sentinel's LIST_PAGE, the rest at LIST_MAX (a filter, a sort, Select all) — one read at a time; it
  // joins the loaded pages only where they end (a page read before a re-read is dropped)
  const paging = useRef(false);
  // every page that came (joined or dropped) makes the observer and the rest's loop look again; a failed one does not (no
  // loop on a server that keeps refusing — the next scroll asks again)
  const [pagesIn, setPagesIn] = useState(0);
  const fetchPage = useCallback(
    (limit: number) => {
      if (!data?.has_more || paging.current) return;
      paging.current = true;
      const key = listKey;
      readSavedList(url.folder, sub, { offset: data.offset + data.limit, limit })
        .then((page) => {
          paging.current = false;
          setPagesIn((n) => n + 1);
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
    [data, listKey, url.folder, sub],
  );
  // the grid's end in view (800 px ahead, in the scroller) → the next page; the observer is made again with every page,
  // so a sentinel still in view after one asks for the next
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) fetchPage(LIST_PAGE);
      },
      { root: scroller.current, rootMargin: "0px 0px 800px 0px" },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [sentinel, fetchPage, pagesIn]);
  // a filter, a sort or Select all works on every entry: the rest loads first, a page after the other
  const filtering = !!url.type || !!url.character || url.sort !== "saved" || !!q.trim();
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
  const badge = (url.type ? 1 : 0) + (url.character ? 1 : 0) + (url.sort !== "saved" ? 1 : 0) + (q.trim() ? 1 : 0);
  const zoomBy = (d: number) => {
    const z = Math.max(0, Math.min(TR_COLS.length - 1, prefs.zoom + d));
    setPref("zoom", z, [COLS_KEY, String(z)]);
  };
  useViewTools(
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
    </ViewToolsView>,
  );

  // ── the controls ──
  // LT1: while pages are missing (and nothing filters) the whole set's counts; else what the view shows, as before
  const countText = !entries ? "" : hasMore && !filtering && data ? SAVED_COPY.countLine(data.entry_total, data.output_total) : SAVED_COPY.countLine(shown.length, outItems.length);
  const meta = tree.folders ? SAVED_COPY.meta(tree.reels, tree.folderCount, tree.outputs) : "";
  const sortDrop = (
    <Drop label={SORT_LABEL[url.sort]} chosen={url.sort !== "saved"} title={SAVED_COPY.sort} control="sort">
      {(close) => (
        <>
          {(["saved", "posted", "length"] as SavedSort[]).map((k) => (
            <MenuRow key={k} on={url.sort === k} label={SORT_LABEL[k]} data={k} onPick={() => (setUrl({ sort: k }), close())} />
          ))}
        </>
      )}
    </Drop>
  );
  const search = (ph: boolean) => (
    <label className={`tr-search${ph ? " ph" : ""}`} data-control="search">
      {Glyph.search(ph ? 16 : 13)}
      <input type="search" value={q} placeholder={SAVED_COPY.searchPlaceholder} aria-label={SAVED_COPY.search} spellCheck={false} autoComplete="off" onChange={(e) => setQ(e.target.value)} />
    </label>
  );
  const subToggle = (ph: boolean) =>
    url.folder ? (
      <button type="button" className={`svd-sub${prefs.sub ? " on" : ""}${ph ? " ph" : ""}`} aria-pressed={prefs.sub} title={SAVED_COPY.includeSubTip} onClick={() => setPref("sub", !prefs.sub, [SUB_KEY, prefs.sub ? "off" : "on"])} data-control="subfolders">
        <span className="bx">{prefs.sub && Glyph.tick(10)}</span>
        {SAVED_COPY.includeSub}
      </button>
    ) : null;
  // SR3: the set bar per the rule — Saved's verbs are icon buttons in the tools pill (their tooltips: panelModel PANEL_COPY)
  const setRemoveLabel = allView ? PANEL_COPY.removeSaved(total) : PANEL_COPY.removeHere(total);
  const setBar = selOn && !phone && (
    <ActionSetBar
      n={total}
      hidden={bar.hidden + more.hidden}
      allN={bar.allN + more.allN}
      title={countWordsOf(shape)}
      onSelectAll={selectAll}
      onClear={clearSel}
      tools={<ToolsSaved n={total} ids={setIdsText(bar.rows)} idsN={bar.rows.length} onMove={(a) => setMove(a)} onDownload={setDownload} busy={dl.busy} onRemove={() => void setRemove()} removeLabel={setRemoveLabel} />}
      canDo={shape.main !== null}
      onDo={() => setPanel("open")}
      onDone={endSelect}
    />
  );

  const crumb = trashView ? [TRASH_COPY.trash] : node ? node.path.split(" / ") : [];
  const up = trashView || !!node;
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
    </>
  );
  const row2 = trashView ? (
    <>
      <span className="sp" />
      <Count text={trash.countText} />
    </>
  ) : (
    <>
      <Seg label="Type" opts={TYPE_OPTS} value={url.type ?? "all"} onPick={(k) => setUrl({ type: k === "all" ? null : (k as TypeKey) })} />
      <CharacterDrop chars={chars} value={url.character} onPick={(id) => setUrl({ character: id })} />
      {sortDrop}
      {search(false)}
      <span className="sp" />
      {subToggle(false)}
      <Count text={countText} />
    </>
  );

  const cols = TR_COLS[prefs.zoom] ?? TR_COLS[TR_COLS_DEFAULT];
  const noFolders = !!tree.folders && tree.folders.length === 0;
  const body = trashView ? (
    trash.body
  ) : setup ? (
    <div className="tr-empty col" data-saved-setup>
      <b>{SAVED_COPY.setup}</b>
      <span>{SAVED_COPY.setupDetail}</span>
    </div>
  ) : list.error && !entries ? (
    <div className="tr-empty">
      <span>{list.error}</span>
      <button type="button" onClick={reload}>
        Reload
      </button>
    </div>
  ) : noFolders && entries && !hasMore && entries.length === 0 && outputs?.length === 0 ? (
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
  ) : entries && !hasMore && entries.length === 0 && outputs?.length === 0 ? (
    <div className="tr-empty" data-saved-empty="folder">
      <span>{url.folder ? SAVED_COPY.emptyFolder : SAVED_COPY.emptyAll}</span>
    </div>
  ) : entries && !hasMore && shown.length === 0 && outItems.length === 0 ? (
    <div className="tr-empty">
      <span>{SAVED_COPY.emptyFilter}</span>
    </div>
  ) : entries ? (
    <>
      {shown.length > 0 && (
        <TrendingReels
          rows={tiles}
          cols={cols}
          shape={prefs.shape}
          phone={phone}
          openKey={openKey ? entryOfLbKey(openKey) : null}
          select={selOn}
          selected={selected}
          onOpen={(id) => setOpenKey(lbKeyOfEntry(id))}
          onToggle={onToggle}
          onHold={holdSelect}
          onPaint={paintPick}
          onDownload={(id) => {
            const r = rowById.get(id);
            void download(r?.post ?? id, r?.slide ?? 0);
          }}
          onDragStart={phone ? undefined : onDragStart}
        />
      )}
      {/* LT1: the next page's sentinel — under the reels while their list goes on, else under the outputs */}
      {hasMore && reelsMore && sentinelEl}
      {/* SO1: the folder's own outputs, under its reels (the Feed's tiles; skipped when none) */}
      {outItems.length > 0 && (
        <div className="svd-outs" data-saved-outputs>
          <div className="fd-head svd-outh">
            <span className="t">{SAVED_COPY.outputsHead}</span>{" "}
            <span className="f">{`· ${outItems.length.toLocaleString("en-US")}`}</span>
          </div>
          <FeedGrid
            sections={[{ key: "outputs", title: "", facts: "", items: outItems }]}
            shape={prefs.shape}
            size={outSizeOf(prefs.zoom)}
            phone={phone}
            openKey={openKey}
            onOpen={setOpenKey}
            select={selOn}
            selectedRows={outSel}
            onToggle={onOutToggle}
            onHold={onOutHold}
            canPick={selectableItem}
            onPaint={onOutPaint}
          />
        </div>
      )}
      {hasMore && !reelsMore && sentinelEl}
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
      onCreate={onCreate}
      onRename={onRename}
      onMoveFolder={(id, anchor) => setPicker({ mode: { kind: "folder", id }, anchor })}
      onDelete={onDelete}
      onDrop={(id, e) => void onDrop(id, e)}
      trash={tree.folders ? tree.trash : null}
      trashOn={trashView}
      onTrash={goTrash}
    />
  );

  return (
    <div className="tr-root svd-root" data-select={selOn || (trashView && !!trash.phoneBar) ? "on" : undefined} data-trash={trashView ? "on" : undefined}>
      {phone ? (
        <div className="tr-sub svd-psub">
          <button type="button" className="svd-fbtn" onClick={() => setFolderSheet(true)} data-folder-button>
            {trashView ? Glyph.trash(16) : node ? Glyph.folder(16) : Glyph.bookmark(15)}
            <span className="l">{trashView ? TRASH_COPY.trash : node ? node.name : SAVED_COPY.allSaved}</span>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          <span className="sp" />
        </div>
      ) : (
        <div className="tr-heads">
          <div className="tr-h1">{row1}</div>
          <div className="tr-h2">{row2}</div>
        </div>
      )}
      {!phone && treePane}
      <div className="tr-scroll svd-scroll" ref={scroller}>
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
          <SheetGroup label="Type">
            <Seg phone label="Type" opts={TYPE_OPTS} value={url.type ?? "all"} onPick={(k) => setUrl({ type: k === "all" ? null : (k as TypeKey) })} />
          </SheetGroup>
          <SheetGroup label="Character">
            <CharacterChips chars={chars} value={url.character} onPick={(id) => setUrl({ character: id })} short={shortName} />
          </SheetGroup>
          <SheetGroup label={SAVED_COPY.sort}>
            <Seg phone label={SAVED_COPY.sort} opts={(["saved", "posted", "length"] as SavedSort[]).map((k) => ({ key: k, label: SORT_LABEL[k] }))} value={url.sort} onPick={(k) => setUrl({ sort: k as SavedSort })} />
          </SheetGroup>
          <SheetGroup label={SAVED_COPY.search}>{search(true)}</SheetGroup>
          {url.folder && <SheetGroup label={SAVED_COPY.includeSub}>{subToggle(true)}</SheetGroup>}
        </FilterSheetFrame>
      )}
      {phone && trashView && trash.phoneBar}
      {phone && selOn && (
        <PhoneActionBar
          tools={<ToolsSaved phone n={total} ids={setIdsText(bar.rows)} idsN={bar.rows.length} onMove={() => setMove(null)} onDownload={setDownload} busy={dl.busy} onRemove={() => void setRemove()} removeLabel={setRemoveLabel} />}
          canDo={shape.main !== null}
          onDo={() => setPanel("open")}
        />
      )}
      {selOn && panel && (
        <StudioPanel
          shape={shape}
          src="saved"
          forIds={bar.rows.map((r) => r.character?.id ?? null)}
          hint={char?.id ?? null}
          collapsed={panel === "collapsed"}
          phone={phone}
          onCollapse={() => setPanel("collapsed")}
          onExpand={() => setPanel("open")}
          onOpened={(href) => {
            endSelect();
            router.push(href);
          }}
        />
      )}
      {picker && (
        <SavePicker
          mode={picker.mode}
          anchor={picker.anchor}
          phone={phone}
          onClose={() => setPicker(null)}
          onDone={(d) => {
            setPicker(null);
            if (picker.mode.kind === "folder") toast({ kind: "ok", title: SAVED_COPY.movedTo(d.folder.path) });
            else {
              toast({ kind: "ok", title: SAVED_COPY.movedTo(d.folder.path) });
              setPicks((p) => (p ? new Map() : p));
              setOutSel(NO_ROWS);
            }
            reload();
          }}
        />
      )}
      <Lightbox items={lbItems} openKey={selOn ? null : openKey} onOpen={setOpenKey} variant="trending" onDownload={(it) => download(it.post?.id ?? entryOfLbKey(it.key), it.post?.index ?? 0)} characterHint={lbHint} saved={lbSaved} />
      {/* SO1: the outputs' lightbox (the Feed's; one openKey — the keys never clash) */}
      <Lightbox items={outLb} openKey={selOn ? null : openKey} onOpen={setOpenKey} saved={lbOutSaved} />
    </div>
  );
}
