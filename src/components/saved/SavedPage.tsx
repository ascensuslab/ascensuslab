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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Lightbox from "@/components/lightbox/Lightbox";
import { toast } from "@/components/ui/feedback";
import { downloadUrl } from "@/lib/download";
import { posterUrlOf } from "@/lib/poster";
import { useIsPhone } from "@/lib/useIsPhone";
import { FilterTool, ShapeZoomTools, SoundTool, ViewToolsView, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import Sheet from "@/components/shell/Sheet";
import type { TrendingCopiedFile, TrendingCopy } from "@/lib/trending/types";
import CopySheet, { type CopyReel } from "@/components/trending/copy/CopySheet";
import { clearInputs, type QueueAnswer } from "@/components/trending/copy/useCopyData";
import { PhoneSelBar, PhoneSelSummary, QueuedToast, SetBar, useSetPrice } from "@/components/trending/TrendingSelect";
import TrendingReels, { type GridRow } from "@/components/trending/TrendingReels";
import { CharacterChips, CharacterDrop, Count, Drop, FilterSheetFrame, MenuRow, Seg, SheetGroup } from "@/components/trending/TrendingFilter";
import { useDoneMarks, useOurCharacters } from "@/components/trending/useTrendingContext";
import { useProfiles } from "@/components/trending/TrendingProfiles";
import { TR_COLS, TR_COLS_DEFAULT, entryOfLbKey, lbItemsOfEntry, lbKeyOfEntry, reelRowsOf, selectAllOf, selectable, setBarOf, setIdsText, setPickOf, shortName, tileOf, toggleOf, withCopies, type OurCharacter, type ReelRow } from "@/components/trending/trendingModel";
import { selectModeOn } from "@/lib/ui/useHold";
import { SAVED_COPY, entryIdOf, filterEntries, findNode, readSavedUrl, savedSearch, sortEntries, type SavedEntry, type SavedSort, type SavedUrl } from "@/lib/saved/model";
import { ancestorsOf } from "@/components/saved/savedView";
import SavedTree, { DRAG_TYPE } from "@/components/saved/SavedTree";
import SavePicker, { Glyph, type PickerMode } from "@/components/saved/SavePicker";
import { PhoneSetMoveButtons, SetMoveButtons } from "@/components/saved/SetButtons";
import type { LbSaved } from "@/components/saved/SaveRows";
import { useTrashView } from "@/components/saved/TrashView";
import { useDownloadSet } from "@/components/feed/useDownloadSet";
import { TRASH_COPY } from "@/lib/saved/trashModel";
import FeedGrid from "@/components/feed/FeedGrid";
import { feedItemsOf, feedSelOf, lightboxItemsOf, rowIdOf, selectAllRows, selectableItem, setRow, toggleRow, type FeedItem, type FeedRuns } from "@/components/feed/feedItems";
import { mergeRows } from "@/lib/jobs";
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
const QUEUED_CLOSE_MS = 700;
const TOAST_MS = 6000;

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
 *  with its file); the Copy sheet takes the reels among them only (`selectable`) */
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
  useEffect(() => {
    if (trashView) return; // Saved › Trash reads its own (TrashView)
    let on = true;
    readSavedList(url.folder, sub)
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
  const entries: SavedEntry[] | null = list.key === listKey ? (list.data?.entries ?? null) : null;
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

  // the copies Queue answered here (Queued at once on the tiles)
  const [localCopies, setLocalCopies] = useState<Record<string, TrendingCopy[]>>({});
  // the posts / reels once each (PI1: a post and its picture share one)
  const items = useMemo(() => withCopies([...new Map((entries ?? []).map((e) => [e.item.id, e.item])).values()], localCopies), [entries, localCopies]);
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
  const [copyOpen, setCopyOpen] = useState(false);
  const sheetOn = selOn && copyOpen;
  const bar = setBarOf(selected, picks ? [...rows, ...[...picks.values()].filter((r) => !rowById.has(r.item.id))] : [], shown, savedPick);
  /** PI1: what the Copy sheet takes — the set's reels (a post / a picture is not copied as a reel) */
  const copyRows = bar.rows.filter(selectable);
  /** the whole set: the reels + the outputs (SO1) */
  const total = bar.rows.length + outSet.n;
  const setPrice = useSetPrice(selOn ? copyRows : [], char?.id ?? null, chars.map((c) => c.id));
  const endSelect = () => {
    setPicks(null);
    setOutSel(NO_ROWS);
    setCopyOpen(false);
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
    // SP1: a set emptied by a click / a paint left the mode with the Copy sheet's flag as it was — a new set starts shut
    setCopyOpen(false);
    setPicks(new Map([[id, r]]));
  };
  // SP1: a paint over a reel — set in or out (the mode is on: the paint's first reel went through the hold's own action;
  // a paint that empties the set ends it)
  const paintPick = (id: string, value: boolean) => {
    const r = rowById.get(id);
    if (!r || !savedPick(r)) return;
    setPicks((p) => (p ? setPickOf(p, id, r, value) : p));
  };
  const selectAll = () => {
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
    setCopyOpen(false);
    setPicks(new Map());
    setOutSel(toggleRow(NO_ROWS, it, selectableItem));
  };
  const onOutPaint = (key: string, value: boolean) => {
    const it = outOf(key);
    if (it) setOutSel((s) => setRow(s, it, value, selectableItem));
  };
  // Clear empties the set — and the empty set leaves the mode (SP1: the phone's Clear too; the set's inputs go with it)
  const clearSel = endSelect;
  const dropPick = (id: string) =>
    setPicks((p) => {
      if (!p?.has(id)) return p;
      const m = new Map(p);
      m.delete(id);
      return m;
    });
  const copyReels: CopyReel[] = copyRows.map((r) => {
    const m = r.item.media[0];
    return { id: r.item.id, handle: r.item.author_handle.startsWith("@") ? r.item.author_handle : `@${r.item.author_handle}`, seconds: m?.duration_seconds ?? 0, thumb: m?.poster_url ?? posterUrlOf(m?.url) ?? null, forCharacterId: r.character?.id ?? null };
  });
  const [queuedToast, setQueuedToast] = useState<{ n: number; run: string } | null>(null);
  const timers = useRef<{ close?: ReturnType<typeof setTimeout>; toast?: ReturnType<typeof setTimeout> }>({});
  useEffect(() => {
    const t = timers.current;
    return () => {
      clearTimeout(t.close);
      clearTimeout(t.toast);
    };
  }, []);
  const onQueued = (a: QueueAnswer & { character_id: string }) => {
    const charId = a.character_id;
    if (charId)
      setLocalCopies((prev) => {
        const next = { ...prev };
        for (const it of a.items) next[it.reel_id] = [{ character_id: charId, run_id: it.run_id, batch_id: a.run_id, status: "queued" }, ...(next[it.reel_id] ?? [])];
        return next;
      });
    clearTimeout(timers.current.close);
    timers.current.close = setTimeout(() => {
      setCopyOpen(false);
      setPicks(null);
      setOutSel(NO_ROWS);
      setQueuedToast({ n: a.items.length, run: a.run_id });
      clearTimeout(timers.current.toast);
      timers.current.toast = setTimeout(() => setQueuedToast(null), TOAST_MS);
    }, QUEUED_CLOSE_MS);
  };
  useEffect(() => {
    if (!sheetOn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setCopyOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOn]);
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
  // VT2: Esc leaves the mode (the Copy sheet and the folder picker take their own Esc first)
  useEffect(() => {
    if (!selOn || sheetOn || picker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        setPicks(null);
        setOutSel(NO_ROWS);
        setCopyOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selOn, sheetOn, picker]);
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
      const where = byId.get(r.item.id)?.saves[0]?.folder ?? null;
      const n = r.item.type === "carousel" ? r.item.media.length : 1;
      // the items carry the post's own id (`post`, Do manually, Save to…); a picture's id = its address (lbItemsOfEntry)
      const real = r.slide === null ? r : { ...r, item: { ...r.item, id: r.post } };
      return lbItemsOfEntry(real, r.slide).map((x) => {
        const i = x.post?.index ?? 0;
        return where ? { ...x, sub: n > 1 ? `${where} · ${i + 1}/${n}` : where } : x;
      });
    });
  const openEntry = openKey ? byId.get(entryOfLbKey(openKey)) : undefined;
  const lbHint = openEntry?.saves[0]?.character_id ?? char?.id ?? null;
  // SO1: the outputs' walk (the finished ones, in the block's order), each with its folder as the second line
  const outLb = lightboxItemsOf(outItems.filter((it) => it.status === "done" && it.url), outItems).map((x) => {
    const where = outByRow.get(x.key.split("#")[0])?.saves[0]?.folder;
    return where ? { ...x, sub: where } : x;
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
  const countText = entries ? SAVED_COPY.countLine(shown.length, outItems.length) : "";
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
  const setBar = selOn && !phone && (
    <SetBar
      bar={bar}
      sheetOpen={sheetOn}
      price={setPrice}
      onSelectAll={selectAll}
      onClear={clearSel}
      onCopy={() => setCopyOpen(true)}
      extra={<SetMoveButtons n={total} onMove={(a) => setMove(a)} onRemove={() => void setRemove()} removeLabel={allView ? SAVED_COPY.removeFromSaved : SAVED_COPY.remove} onDownload={setDownload} busy={dl.busy} />}
      copyN={copyRows.length}
      more={more}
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
  ) : noFolders && entries && entries.length === 0 && outputs?.length === 0 ? (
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
  ) : entries && entries.length === 0 && outputs?.length === 0 ? (
    <div className="tr-empty" data-saved-empty="folder">
      <span>{url.folder ? SAVED_COPY.emptyFolder : SAVED_COPY.emptyAll}</span>
    </div>
  ) : entries && shown.length === 0 && outItems.length === 0 ? (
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
          <div className={`tr-h1${sheetOn ? " sheet" : ""}`}>{row1}</div>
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
        <PhoneSelBar
          n={copyRows.length}
          all={total}
          ids={setIdsText(bar.rows)}
          price={setPrice}
          onClear={clearSel}
          onCopy={() => setCopyOpen(true)}
          noIds
          extra={<PhoneSetMoveButtons n={total} onMove={() => setMove(null)} onRemove={() => void setRemove()} removeLabel={removeLabel} onDownload={setDownload} busy={dl.busy} />}
        />
      )}
      {sheetOn && <CopySheet mode="set" reels={copyReels} placement="page" phone={phone} characterHint={char?.id ?? null} onClose={() => setCopyOpen(false)} onQueued={onQueued} onRemove={dropPick} />}
      {queuedToast && !selOn && <QueuedToast n={queuedToast.n} run={queuedToast.run} phone={phone} />}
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
