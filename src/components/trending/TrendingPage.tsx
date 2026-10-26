"use client";

// Trending — the hub (round 9, slice H1, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §1 the mirror, §3
// Sound, §6 Profiles as cards, §7 a profile's library, §8 the phone; README "Global changes"; docs/TRENDING_HUB_PLAN.md).
// Read-only toward the agency (no Add / Follow / Remove / Scrap Stories); Done / Retire per character stay the lightbox's.
// Desktop (1440 × 900, the page never scrolls — the grid scrolls inside):
//   - the glass strip: its view tools are shape · − · + only — the Filter button is gone on Trending (§1 "Layout").
//   - header row 1 (top 48, 52 high, padding 0 16px, gap 12): Trending ∣ Profiles + the meta; a library's crumb instead.
//     The right end is the set bar's (H3).
//   - header row 2 (top 100, 44 high, padding 0 16px, gap 8, the hairline under it): the filter row, in the open (not
//     glass). Neither row has a background (both sit on the ambient picture under the veil).
//   - the grid (top 145 → the bottom, overflow auto, padding 2, the hairline scrollbar).
// Every filter lives in the URL (reference-data/trending-filters.json) — `type country status network tag…
// character added_by`; Profiles `view=profiles&network&country&character`; a library `profile=…[&network][&kind][&status]
// &character`. A filter click rewrites the URL in place (history.replaceState — instant, no server round trip; Back
// leaves Trending, not each click); a view change pushes. Sound is per browser (localStorage rs.trending.sound, not in
// the URL); so are the shape / size (rs.trending.shape / rs.trending.cols) and the last character used
// (rs.trending.character — §1 "Defaults: Character the last used"; the URL's `character` wins when it names one).
// The data path is the one U6 / T1 left: the Trending tab read whole (pages of 50, up to 1,000) for the chosen kind with
// status=all, split here per character; a library 200 by itself, more on scroll. The other kind's count is one extra
// read of the same route (useKindTotal). Queued / Done come from `item.copies` (H2's field) and our marks.
// Phone (≤ 700 px, §8): the shell's Feed | Trending switch; a 44 px second bar (Reels ∣ Profiles, or a library's
// Reels · n ∣ Posts · n ∣ Highlights · n; Sound and Select on the right); the summary line; 2-up tiles; the filter as a
// tall sheet with the row's controls (the strip's Filter carries a count badge); a library is a pushed screen.
// Select mode (slice H3 — CHANGES §2, §4 "Queued", §7 "Select", §8; plan calls 1 + 6): the Select toggle enters it (on
// Trending and on a library's Reels — not Posts / Highlights this round); a tile click toggles the reel; the set bar sits at
// the right end of header row 1 (the phone: the summary line + the bottom action bar, the tab bar hidden). A reel a
// filter hides stays selected (`3 selected · 1 hidden`). `Copy {n} reels…` mounts H2's CopySheet (`mode: "set"`, the page
// placement — 440 wide under the strip; the phone's sheet at top 56) with the reels in grid order. After Queue: the
// answered runs are patched onto the loaded items (the tiles read Queued at once), and ~0.7 s later the sheet closes,
// Select mode ends and the toast shows. Another view (Profiles, a library, Posts) leaves the mode. No Shift-click, no ⌘A.
// Press and hold (HS1, 2026-10-25 — opus5-changes/2026-10-25-hold-select/BRIEF.md): 450 ms on a tile the view's Select
// could pick (the Trending tab: a reel; a library: a reel or a picture-first post — `pick`) enters the mode with it
// picked (src/lib/ui/useHold.ts; the lightbox stays shut); in the mode a hold is a click (a toggle). Highlights and
// Profiles have no mode: no hold.
// SP1 (2026-10-25 — opus5-changes/2026-10-25-select-paint/BRIEF.md): a mouse press on a pickable tile's media that moves
// past 8 px PAINTS (TrendingReels / useHold usePaint) — the first tile takes the opposite of its state (outside the mode:
// the mode on with it, as the hold), every pickable tile entered the same; the lightbox stays shut. The empty set leaves
// the mode (useHold selectModeOn): unpicking the last tile (a click, a paint, Clear — the phone's too — or the Copy
// sheet's last ×) ends it at once — the set bar goes, the hover boxes are back.
// Recreate (AR3, 2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR3"): a profile's library selects on its
// Reels AND its Posts (one selection per library — Reels ↔ Posts keeps it, Highlights leaves the mode); a post (slide 1 a
// picture) is pickable there (recreateModel.libraryPick). The set bar gains `Recreate {n} with Qwen…` (n = the posts; the
// Posts tab's black verb — Copy … reels drops to a text verb; the Reels tab's text verb), a mixed set says how many reels
// are skipped ("reels go through Video"). It opens RecreateSheet (the Copy sheet's placement); after Run the sheet closes,
// the mode ends and a toast points at History. Copy … reels and its price take the set's reels only.
// VT2 (2026-10-25 — designer round 11 + Daniel's changes A and B; opus5-changes/2026-10-25-view-tools/BRIEF.md): the
// header is the shell's alone (shape · − · + left it): the floating control (ViewTools.tsx) carries shape · | · − · + ·
// | · the sound (the app's one volume — Trending's Sound toggle and its "rs.trending.sound" pref are gone; the old pref
// seeds the mute once, src/lib/ui/volume.ts); the phone's corner holds Filter (+ its badge) · | · the sound (a library:
// the sound — its Filter stays in the pushed strip). NO Select button (change A): the hover box on a pickable tile (or
// the hold) enters the mode; Done (the set bar's right end / the phone's summary line), Esc, or the desktop's Clear leave
// it. The grid's foot keeps 68 px (72 on the phone) clear of the control.
// Saved (SV1, 2026-10-19 — opus5-changes/2026-10-19-saved/BRIEF.md §3): the lightbox's `Save to…` row and the set bar's
// `Save to…` (the phone: a bookmark button in the action bar) open the folder picker; a save patches the loaded items'
// `saved` count at once (the tiles' bookmark), the next read brings it from saved_items. Nothing spent.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Lightbox, { type LbItem } from "@/components/lightbox/Lightbox";
import { toast } from "@/components/ui/feedback";
import { SAVED_COPY } from "@/lib/saved/model";
import { downloadUrl } from "@/lib/download";
import type { TrendingCopiedFile, TrendingCopy, TrendingProfile } from "@/lib/trending/types";
import { FilterTool, ShapeZoomTools, SoundTool, ViewToolsView, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { selectModeOn } from "@/lib/ui/useHold";
import CopySheet, { type CopyReel } from "@/components/trending/copy/CopySheet";
import SavePicker from "@/components/saved/SavePicker";
import { SetSaveButton, PhoneSetSaveButton } from "@/components/saved/SetButtons";
import { savedHref, type LbSaved } from "@/components/saved/SaveRows";
import { saveCharacterOf } from "@/components/saved/savedView";
import { clearInputs, type QueueAnswer } from "@/components/trending/copy/useCopyData";
import { PhoneRecreateButton, PhoneSelBar, PhoneSelSummary, QueuedToast, SetBar, useSetPrice } from "@/components/trending/TrendingSelect";
import RecreateSheet, { useRecreateCharacters, useRecreatePrice } from "@/components/trending/RecreateSheet";
import { RC_COPY, RECREATE_MAX, libraryPick, recreateCharacterOf, recreatePriceOf, recreateSetOf, recreateVerbOf } from "@/components/trending/recreateModel";
import { lastUsed } from "@/components/trending/copy/useCopyData";
import { posterUrlOf } from "@/lib/poster";
import { useAmbient } from "@/components/shell/Ambient";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import type { PushedStripProps } from "@/components/shell/PhoneStrip";
import Segmented from "@/components/shell/Segmented";
import { useIsPhone } from "@/lib/useIsPhone";
import { useTrending, useTrendingMeta, useKindTotal, type FeedSource } from "@/components/trending/useTrending";
import { ProfileCards, TypeTags, useProfiles } from "@/components/trending/TrendingProfiles";
import { AccountTypeList, TypeSearch, useAccountTypes } from "@/components/trending/TrendingAccountTypes";
import { TrendingHighlights, useHighlights } from "@/components/trending/TrendingHighlights";
import TrendingReels, { PlatformGlyph, type GridRow } from "@/components/trending/TrendingReels";
import {
  CharacterChips,
  CharacterDrop,
  Chips,
  Count,
  Drop,
  FilterSheetFrame,
  MenuRow,
  Seg,
  SheetGroup,
  networkOpts,
  regionOpts,
  type SegOpt,
} from "@/components/trending/TrendingFilter";
import { useDoneMarks, useOurCharacters } from "@/components/trending/useTrendingContext";
import { useNow } from "@/components/trending/useNow";
import {
  ADDED_PROFILES,
  NETWORK_ORDER,
  STATUS_ORDER,
  TR_COLS,
  TR_COLS_DEFAULT,
  TR_COPY,
  addedChoices,
  agencyIndex,
  characterOfProfile,
  countsOf,
  filterBadge,
  filterRows,
  lbItemOf,
  libRows,
  libSearch,
  modelChoiceOf,
  modelChoicesOf,
  profSearch,
  profileCardOf,
  profilePasses,
  profileTypeChoices,
  typeCountriesOf,
  typeSectionsOf,
  typesMetaOf,
  typesSearch,
  readTrUrl,
  reelRowsOf,
  regionsOf,
  selectAllOf,
  selectable,
  setBarOf,
  setIdsText,
  shortName,
  statusOfRow,
  tileOf,
  todoCount,
  setPickOf,
  toggleOf,
  topTags,
  trSearch,
  withCopies,
  type AccountCard,
  type LibFilters,
  type LibKind,
  type OurCharacter,
  type Platform,
  type ProfFilters,
  type ReelRow,
  type TrFilters,
  type TrStatus,
  type TrType,
  type TypeFilters,
} from "@/components/trending/trendingModel";
import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/trending/trending.css";

const SHAPE_KEY = "rs.trending.shape";
const COLS_KEY = "rs.trending.cols";
const CHAR_KEY = "rs.trending.character";
/** the Trending tab is read whole up to this many reels; a profile's library this many, then on scroll */
const TRENDING_CAP = 1000;
const PROFILE_CAP = 200;

const keep = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // not kept (a private window)
  }
};

type Prefs = { shape: "rows" | "square"; zoom: number; lastChar: string | null };
/** Select mode: the list it selects in (`key`) and the picked rows by id (kept as picked, so a Type switch that reloads
 *  the list does not drop them — plan, call 1) */
type SelState = { key: string; picks: ReadonlyMap<string, ReelRow> };
const NONE: ReadonlySet<string> = new Set();
/** the sheet closes this long after Queue answers (CHANGES §4 "Queued": "about 0.7 s later"); the toast stays 6 s */
const QUEUED_CLOSE_MS = 700;
const TOAST_MS = 6000;

export default function TrendingPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const qs = params.toString();
  const phone = useIsPhone();
  const now = useNow(60_000);

  // the per-browser choices (read after mount — the server and the hydration pass draw the defaults)
  const [prefs, setPrefs] = useState<Prefs>({ shape: "rows", zoom: TR_COLS_DEFAULT, lastChar: null });
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const z = Number(localStorage.getItem(COLS_KEY) ?? NaN);
        const c = localStorage.getItem(CHAR_KEY);
        setPrefs({
          shape: localStorage.getItem(SHAPE_KEY) === "square" ? "square" : "rows",
          zoom: Number.isInteger(z) && z >= 0 && z < TR_COLS.length ? z : TR_COLS_DEFAULT,
          lastChar: c && c !== "all" ? c : null,
        });
      } catch {
        // the defaults
      }
    });
  }, []);
  const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K], store: [string, string]) => {
    setPrefs((p) => ({ ...p, [k]: v }));
    keep(store[0], store[1]);
  };

  const url = useMemo(() => readTrUrl(new URLSearchParams(qs), prefs.lastChar), [qs, prefs.lastChar]);
  const { view, profile } = url;
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);

  // the data (Profiles keeps the Trending read loaded, so the way back is instant)
  const libKind: LibKind = url.lib.kind;
  const src: FeedSource =
    view === "library" && profile
      ? { kind: "profile", handle: profile.handle, ...(profile.network ? { network: profile.network } : {}), library: libKind === "posts" ? "posts" : "reels", status: "all" }
      : { kind: "trending", filters: { type: url.tr.type, status: "all" } };
  const feed = useTrending(src);
  const { meta } = useTrendingMeta();
  const prof = useProfiles(true);
  // AT1: the account types — read while their scope is open (the server syncs first when its copy is > 10 min old)
  const at = useAccountTypes(view === "types");
  // the search as typed (null = the URL's); the filter reads it at once, the URL follows in place
  const [qDraft, setQDraft] = useState<string | null>(null);
  const typesQ = qDraft ?? url.types.q;
  const typeF: TypeFilters = { ...url.types, q: typesQ };
  // the blocks opened by hand; the one a tag named (?type=) opens by itself
  const [openTypes, setOpenTypes] = useState<ReadonlySet<string>>(new Set());
  const [closedUrlType, setClosedUrlType] = useState<string | null>(null);
  // where a library was opened from (its crumb goes back there)
  const [libFrom, setLibFrom] = useState<"profiles" | "types">("profiles");
  const chars = useOurCharacters();
  const marks = useDoneMarks();
  const otherTotal = useKindTotal(view === "reels" ? (url.tr.type === "reel" ? "carousel" : "reel") : null);
  const index = useMemo(() => agencyIndex(chars), [chars]);
  const shownProfile: TrendingProfile | null = profile
    ? ((prof.profiles ?? []).find((p) => p.handle === profile.handle && (!profile.network || p.network === profile.network)) ?? null)
    : null;
  const net = profile?.network ?? shownProfile?.network;
  const tiktok = net === "tiktok";
  const hl = useHighlights(view === "library" && profile && !tiktok ? { handle: profile.handle, ...(net ? { network: net } : {}) } : null);

  // read on by itself (the counts and filters see the whole tab), more on scroll past the cap
  const cap = view === "library" ? PROFILE_CAP : TRENDING_CAP;
  const loaded = feed.items?.length ?? 0;
  const { loadMore } = feed;
  const canMore = !!feed.items && feed.hasMore && !feed.loadingMore && !feed.reloading && !feed.error;
  useEffect(() => {
    if (canMore && loaded < cap) queueMicrotask(loadMore);
  }, [canMore, loaded, cap, loadMore]);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (canMore && (view === "reels" || view === "library") && el.scrollTop + el.clientHeight > el.scrollHeight - 800) loadMore();
  };

  const charOf = useCallback((id: string | null): OurCharacter | null => (id ? (chars.find((c) => c.id === id) ?? null) : null), [chars]);
  // a library opened without a character in the URL: the profile's own For character (the whole profile is for one —
  // §7 "no character chip"), else the last used
  const profileChar = shownProfile ? characterOfProfile(shownProfile, index) : null;
  const libCharId = url.characterGiven ? url.lib.character : (profileChar?.id ?? url.lib.character);
  const trChar = charOf(url.tr.character);
  const libChar = charOf(libCharId);

  const tagName = useCallback((slug: string) => meta?.tags.find((t) => t.slug === slug)?.name ?? slug, [meta]);
  // the copies Queue answered here, on top of the loaded items' own (the next read brings the stored rows)
  const [localCopies, setLocalCopies] = useState<Record<string, TrendingCopy[]>>({});
  // SV1: the saves made here, on top of the loaded items' own `saved` counts (the tiles' bookmark at once)
  const [localSaved, setLocalSaved] = useState<Record<string, number>>({});
  const items = useMemo(() => {
    const withC = withCopies(feed.items ?? [], localCopies);
    return Object.keys(localSaved).length ? withC.map((it) => (localSaved[it.id] && !(it.saved && it.saved >= localSaved[it.id]) ? { ...it, saved: localSaved[it.id] } : it)) : withC;
  }, [feed.items, localCopies, localSaved]);
  const markSaved = useCallback((ids: readonly string[]) => setLocalSaved((m) => {
    const n = { ...m };
    for (const id of ids) n[id] = Math.max(1, n[id] ?? 0);
    return n;
  }), []);
  const lbSaved = useMemo<LbSaved>(() => ({ onSaved: (ids) => markSaved(ids) }), [markSaved]);
  const [setSave, setSetSave] = useState<DOMRect | null | undefined>(undefined);
  const rows = useMemo(() => reelRowsOf(items, chars, prof.profiles, marks), [items, chars, prof.profiles, marks]);
  // (the React compiler memoizes these — manual useMemo here could not be preserved)
  const shown: ReelRow[] = view === "library" ? libRows(rows, { ...url.lib, character: libCharId }, libChar) : filterRows(rows, url.tr, trChar);
  const char = view === "library" ? libChar : trChar;

  // ── Select mode (H3) ──
  // AR3: a library selects on its Reels and its Posts (one selection — the key ignores the tab); Highlights: no mode
  const libSel = view === "library" && !!profile && libKind !== "highlights";
  const selKey = view === "library" && profile ? (libSel ? `lib|${profile.handle}|${profile.network ?? ""}` : null) : view === "reels" ? "reels" : null;
  const pick = libSel ? libraryPick : selectable;
  const [selState, setSelState] = useState<SelState | null>(null);
  // SP1: the empty set leaves the mode
  const selOn = !!selState && !!selKey && selState.key === selKey && selectModeOn(selState.picks);
  const picks = selOn ? selState.picks : null;
  const selected: ReadonlySet<string> = picks ? new Set(picks.keys()) : NONE;
  const [copyOpen, setCopyOpen] = useState(false);
  const [recreateOpen, setRecreateOpen] = useState(false);
  const sheetOn = selOn && (copyOpen || recreateOpen);
  // the picked rows as loaded now (fresh marks), else as picked (a reloaded list)
  const rowIds = new Set(rows.map((r) => r.item.id));
  const bar = setBarOf(selected, picks ? [...rows, ...[...picks.values()].filter((r) => !rowIds.has(r.item.id))] : [], shown, pick);
  // Copy takes the set's reels; Recreate its posts (AR3)
  const reelSet = libSel ? bar.rows.filter(selectable) : bar.rows;
  const rset = recreateSetOf(libSel ? bar.rows : []);
  const setPrice = useSetPrice(selOn ? reelSet : [], char?.id ?? null, chars.map((c) => c.id));
  const rChars = useRecreateCharacters(libSel);
  const rCharId = selOn && rset.posts.length && rChars ? recreateCharacterOf(rset.posts, char?.id ?? null, lastUsed.character(), rChars) : null;
  const rPrice = useRecreatePrice(rCharId && rChars?.find((c) => c.id === rCharId)?.refs.face ? rCharId : null);
  const rVerb = recreateVerbOf({ posts: rset.posts.length, reels: rset.reels }, rPrice.steps ? recreatePriceOf(rPrice.steps, Math.min(RECREATE_MAX, rset.posts.length)).totalText || null : null);
  const recreate = libSel ? { v: rVerb, primary: libKind === "posts", onClick: () => (setCopyOpen(false), setRecreateOpen(true)) } : undefined;
  const endSelect = () => {
    setSelState(null);
    setCopyOpen(false);
    setRecreateOpen(false);
  };
  // H4: the set sheet's kept inputs end with the mode, however it ends (Done / Select, another view, after Queue)
  useEffect(() => {
    if (!selOn) clearInputs("set");
  }, [selOn]);
  const onToggle = (id: string) => {
    const r = rows.find((x) => x.item.id === id);
    setSelState((s) => {
      if (!s || !r) return s;
      const ids = toggleOf(new Set(s.picks.keys()), id);
      const m = new Map(s.picks);
      if (ids.has(id)) m.set(id, r);
      else m.delete(id);
      return { ...s, picks: m };
    });
  };
  // HS1: a hold on a pickable tile — the mode on, that tile picked (false: not taken, the release clicks as usual)
  const holdSelect = (id: string) => {
    const r = rows.find((x) => x.item.id === id);
    if (!selKey || !r || !pick(r)) return false;
    setOpenKey(null);
    setCopyOpen(false);
    setRecreateOpen(false);
    setSelState({ key: selKey, picks: new Map([[id, r]]) });
  };
  // SP1: a paint over a tile — set in or out (the mode is on: the paint's first tile went through the hold's own action;
  // a paint that empties the set ends it)
  const paintPick = (id: string, value: boolean) => {
    const r = rows.find((x) => x.item.id === id);
    if (!r || !pick(r)) return;
    setSelState((s) => {
      if (!s || s.key !== selKey) return s;
      const m = setPickOf(s.picks, id, r, value);
      return m === s.picks ? s : { ...s, picks: m };
    });
  };
  const selectAll = () =>
    setSelState((s) => {
      if (!s) return s;
      const ids = selectAllOf(new Set(s.picks.keys()), shown, pick);
      const m = new Map(s.picks);
      for (const r of shown) if (ids.has(r.item.id) && !m.has(r.item.id)) m.set(r.item.id, r);
      return { ...s, picks: m };
    });
  // Clear empties the set — and the empty set leaves the mode (SP1: the phone's Clear too; the set's inputs go with it)
  const clearSel = endSelect;
  const dropPick = (id: string) =>
    setSelState((s) => {
      if (!s || !s.picks.has(id)) return s;
      const m = new Map(s.picks);
      m.delete(id);
      return { ...s, picks: m };
    });
  // the set for the sheet, in grid order (newest first — §10 "The order of a set"); a library's: its reels (AR3)
  const copyReels: CopyReel[] = reelSet.map((r) => {
    const m = r.item.media[0];
    return {
      id: r.item.id,
      handle: r.item.author_handle.startsWith("@") ? r.item.author_handle : `@${r.item.author_handle}`,
      seconds: m?.duration_seconds ?? 0,
      thumb: m?.poster_url ?? posterUrlOf(m?.url) ?? null,
      forCharacterId: r.character?.id ?? null,
    };
  });
  // after Queue (§4 "Queued"): Queued on the tiles at once; the sheet closes ~0.7 s later, the mode ends, the toast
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
    if (charId) {
      setLocalCopies((prev) => {
        const next = { ...prev };
        for (const it of a.items) next[it.reel_id] = [{ character_id: charId, run_id: it.run_id, batch_id: a.run_id, status: "queued" }, ...(next[it.reel_id] ?? [])];
        return next;
      });
    }
    clearTimeout(timers.current.close);
    timers.current.close = setTimeout(() => {
      setCopyOpen(false);
      setSelState(null);
      setQueuedToast({ n: a.items.length, run: a.run_id });
      clearTimeout(timers.current.toast);
      timers.current.toast = setTimeout(() => setQueuedToast(null), TOAST_MS);
    }, QUEUED_CLOSE_MS);
  };
  // AR3: after Run — the sheet closes, the mode ends, the toast points at the batch in History
  const onRecreated = (a: { runId: string; n: number }) => {
    endSelect();
    toast({ kind: "ok", title: RC_COPY.toast(a.n), action: { label: RC_COPY.toastOpen, run: () => router.push(`/history?run=${encodeURIComponent(a.runId)}`) } });
  };
  // Esc collapses the sheet (H4: its inputs stay — the set bar's Copy reopens it as left; a menu or the Library window
  // inside it takes its own Esc first, in capture)
  useEffect(() => {
    if (!sheetOn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        setCopyOpen(false);
        setRecreateOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOn]);
  // VT2: Esc leaves the mode (a sheet takes its own Esc first — it collapses, the mode stays)
  useEffect(() => {
    if (!selOn || sheetOn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[data-save-picker]")) setSelState(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selOn, sheetOn]);
  // the phone: the tab bar hides while the mode's action bar is up (§8 "Select")
  useHideTabBar(phone && selOn);

  const tiles: GridRow[] = shown.map((r) => ({
    id: r.item.id,
    t: tileOf(r, char, chars, { phone, library: view === "library" }),
    media: r.item.media[0] ? { kind: r.item.media[0].kind, url: r.item.media[0].url, poster_url: r.item.media[0].poster_url } : null,
    ...(libSel ? { pick: libraryPick(r) } : {}),
  }));
  const todoN = view === "library" ? rows.filter((r) => statusOfRow(r, libChar) === "todo").length : todoCount(rows, url.tr, trChar);
  const counts = countsOf(rows, now);
  const regions = useMemo(() => regionsOf([...(meta?.countries ?? []), ...rows.map((r) => r.item.country)]), [rows, meta]);
  const tags = useMemo(() => topTags(rows), [rows]);
  const added = useMemo(() => addedChoices(rows), [rows]);
  const kindCount = (t: TrType): number | null => (t === url.tr.type ? (feed.items ? (feed.hasMore ? Math.max(feed.total, rows.length) : rows.length) : null) : otherTotal);
  // a carousel opens as its slides, one lightbox item each (the tile opens the first)
  const lbItems = shown
    .filter((r) => r.item.media[0]?.url)
    .flatMap((r) => (r.item.type === "carousel" && r.item.media.length > 1 ? r.item.media.map((_, i) => lbItemOf(r, tagName, i)) : [lbItemOf(r, tagName)]));
  const cards = useMemo(() => (prof.profiles ?? []).map((p) => ({ profile: p, card: profileCardOf(p, index, now) })), [prof.profiles, index, now]);
  const shownCards = cards.filter((c) => profilePasses(c.card, url.prof));
  const profRegions = useMemo(() => regionsOf((prof.profiles ?? []).map((p) => p.country)), [prof.profiles]);
  const profTypes = useMemo(() => profileTypeChoices(prof.profiles), [prof.profiles]);
  // AT1: the account types as the section shows them
  const typeList = at.types ?? [];
  const typeChoices = useMemo(() => modelChoicesOf(at.types ?? [], index), [at.types, index]);
  const typeChoice = modelChoiceOf(typeChoices, url.types.model);
  const typeSections = typeSectionsOf(typeList, typeF, index, prof.profiles);
  const typeBlocksN = typeSections.reduce((n, sct) => n + sct.blocks.length, 0);
  const typesMeta = typesMetaOf(typeList);
  const typeCountries = typeCountriesOf(typeList);
  const openSet: ReadonlySet<string> = url.types.type && closedUrlType !== url.types.type ? new Set([...openTypes, url.types.type]) : openTypes;
  const toggleType = (id: string) => {
    const close = openSet.has(id);
    setOpenTypes((o) => {
      const n = new Set(o);
      if (close) n.delete(id);
      else n.add(id);
      return n;
    });
    if (id === url.types.type) setClosedUrlType(close ? id : null);
  };

  useAmbient(rows[0]?.item.media[0]?.poster_url ?? null);

  /** Download original: our copy of the reel (POST /api/trending/copy — the original, byte for byte; reused when there),
   *  then the copy is downloaded; a refusal is said in a toast, nothing opens */
  const download = useCallback(async (id: string) => {
    try {
      const res = await fetch("/api/trending/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, media: [0] }) });
      const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedFile[]; error?: unknown } | null;
      const f = d?.files?.[0];
      if (!res.ok || !f?.url) throw new Error(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`);
      await downloadUrl(f.url);
    } catch (e) {
      toast({ title: "Not downloaded", detail: e instanceof Error ? e.message : String(e) });
    }
  }, []);
  const onDownload = useCallback((it: LbItem) => download(it.key), [download]);

  // the URL: a filter → in place; a view → pushed. The last Trending / Profiles query is kept for the way back.
  const lastQs = useRef<{ reels: string; profiles: string; types: string }>({ reels: "", profiles: "view=profiles", types: "view=types" });
  useEffect(() => {
    if (view === "reels") lastQs.current.reels = qs;
    if (view === "profiles") lastQs.current.profiles = qs || "view=profiles";
    if (view === "types") lastQs.current.types = qs || "view=types";
  }, [view, qs]);
  const to = (q: string) => `${pathname}${q ? `?${q}` : ""}`;
  const replaceQs = (q: string) => {
    setOpenKey(null);
    // null state, as Next's docs say: a state carrying Next's own marker (__NA) is taken as Next's call and never syncs
    // useSearchParams
    window.history.replaceState(null, "", to(q));
  };
  const pushQs = (q: string) => {
    setOpenKey(null);
    setSheet(false);
    setQDraft(null);
    endSelect();
    router.push(to(q), { scroll: false });
  };
  const keepChar = (id: string | null) => {
    keep(CHAR_KEY, id ?? "all");
    setPrefs((p) => ({ ...p, lastChar: id }));
  };
  const setTr = (patch: Partial<TrFilters>) => {
    if ("character" in patch) keepChar(patch.character ?? null);
    replaceQs(trSearch({ ...url.tr, ...patch }));
  };
  const setLib = (patch: Partial<LibFilters>) => {
    if (!profile) return;
    if ("character" in patch) keepChar(patch.character ?? null);
    // AR3: Reels ↔ Posts keep the selection (one per library); Highlights leave the mode
    if (patch.kind && patch.kind !== libKind && patch.kind === "highlights") endSelect();
    replaceQs(libSearch(profile, { ...url.lib, character: libCharId, ...patch }));
  };
  const setProf = (patch: Partial<ProfFilters>) => replaceQs(profSearch({ ...url.prof, ...patch }));
  const setTypes = (patch: Partial<TypeFilters>) => replaceQs(typesSearch({ ...typeF, ...patch }));
  const setTypesQ = (q: string) => {
    setQDraft(q);
    window.history.replaceState(null, "", to(typesSearch({ ...typeF, q })));
  };
  const setView = (v: string) => {
    if (v === "profiles" && view !== "profiles") pushQs(lastQs.current.profiles);
    else if (v === "types" && view !== "types") pushQs(lastQs.current.types);
    else if (v === "reels" && view !== "reels") pushQs(lastQs.current.reels);
  };
  const openLibrary = (p: TrendingProfile) => {
    const twice = (prof.profiles ?? []).filter((x) => x.handle === p.handle).length > 1;
    const c = characterOfProfile(p, index);
    setLibFrom("profiles");
    pushQs(libSearch({ handle: p.handle, ...(twice ? { network: p.network } : {}) }, { kind: "reels", status: "all", character: c?.id ?? url.prof.character ?? prefs.lastChar }));
  };
  // AT1: an account of a type → the existing library (never a not_followed one — its card is not a button)
  const openAccount = (a: AccountCard) => {
    if (!a.open) return;
    const followed = (prof.profiles ?? []).filter((x) => x.handle.toLowerCase() === a.handle.toLowerCase());
    const p = followed.find((x) => x.network === a.network) ?? null;
    const c = p ? characterOfProfile(p, index) : null;
    setLibFrom("types");
    pushQs(libSearch({ handle: p?.handle ?? a.handle, ...(followed.length > 1 || (!p && a.network !== "instagram") ? { network: a.network } : {}) }, { kind: "reels", status: "all", character: c?.id ?? prefs.lastChar }));
  };
  // a profile's tag → the Account types scope, that type alone (opened)
  const openType = (id: string) => {
    setClosedUrlType(null);
    pushQs(typesSearch({ country: null, model: null, q: "", type: id }));
  };
  const toProfiles = () => pushQs(libFrom === "types" ? lastQs.current.types : lastQs.current.profiles);

  // VT2: the floating control — desktop shape · | · − · + · | · sound; the phone Filter (+ its badge) · | · sound (a
  // library: the sound alone — its Filter is the pushed strip's)
  const badge = filterBadge(view, { ...url, lib: { ...url.lib, character: libCharId }, types: typeF });
  const zoomBy = (d: number) => {
    const z = Math.max(0, Math.min(TR_COLS.length - 1, prefs.zoom + d));
    setPref("zoom", z, [COLS_KEY, String(z)]);
  };
  const filterBtn = (
    <button type="button" className={`fd-ptool tr-pfilter${sheet ? " on" : ""}`} aria-label={TR_COPY.filter} aria-expanded={sheet} data-tool="filter" onClick={() => setSheet((o) => !o)}>
      <span className="v">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16 M7 12h10 M10 18h4" />
        </svg>
      </span>
      {badge > 0 && <span className="bdg">{badge}</span>}
    </button>
  );
  useViewTools(
    <ViewToolsView phone={phone}>
      {phone ? (
        view !== "library" && (
          <>
            <FilterTool count={badge} open={sheet} onFilter={() => setSheet((o) => !o)} />
            <VtDivider />
          </>
        )
      ) : (
        <>
          <ShapeZoomTools
            square={prefs.shape === "square"}
            onShape={() => {
              const sh = prefs.shape === "square" ? "rows" : "square";
              setPref("shape", sh, [SHAPE_KEY, sh]);
            }}
            onSmaller={() => zoomBy(-1)}
            onBigger={() => zoomBy(1)}
            atMin={prefs.zoom <= 0}
            atMax={prefs.zoom >= TR_COLS.length - 1}
          />
          <VtDivider />
        </>
      )}
      <SoundTool phone={phone} />
    </ViewToolsView>,
  );
  // a library on the phone is a pushed screen: back · @handle · "48 reels · 12 posts" · the Filter
  const reelN = shownProfile?.reel_count ?? null;
  const postN = shownProfile?.post_count ?? null;
  const libStats = reelN !== null && postN !== null ? TR_COPY.libStats(reelN, postN) : undefined;
  const pushed = useMemo<PushedStripProps | null>(
    () =>
      phone && view === "library" && profile
        ? { title: `@${profile.handle}`, back: libFrom === "types" ? "/trending?view=types" : "/trending?view=profiles", ...(libStats ? { meta: libStats } : {}), actions: filterBtn }
        : null,
    // filterBtn is rebuilt every render; what it shows is the badge and the sheet state
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phone, view, profile?.handle, libStats, badge, sheet, libFrom],
  );
  usePushedStrip(pushed);

  // the open tile scrolls into view as the lightbox steps
  const scroller = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!openKey) return;
    scroller.current?.querySelector(`.tr-tile[data-id="${CSS.escape(openKey.split("#")[0])}"]`)?.scrollIntoView({ block: "nearest" });
  }, [openKey]);

  // ── the controls ──
  const statusOpts = (n: number): SegOpt[] => STATUS_ORDER.map((s) => ({ key: s, label: s === "todo" ? TR_COPY.todo : s === "done" ? TR_COPY.done : TR_COPY.all, count: s === "todo" ? n : null }));
  const typeOpts: SegOpt[] = [
    { key: "reel", label: TR_COPY.reels, count: kindCount("reel") },
    { key: "carousel", label: TR_COPY.carousels, count: kindCount("carousel") },
  ];
  const hlCount = hl.data ? hl.data.highlights.length : tiktok ? 0 : null;
  const libOpts: SegOpt[] = [
    { key: "reels", label: TR_COPY.reels, count: reelN },
    { key: "posts", label: TR_COPY.posts, count: postN },
    { key: "highlights", label: TR_COPY.highlights, count: hlCount },
  ];
  const tagsLabel = url.tr.tags.length ? TR_COPY.tagsMore(`#${tagName(url.tr.tags[0]).replace(/^#/, "")}`, url.tr.tags.length - 1) : TR_COPY.allTags;
  const addedLabel = url.tr.addedBy ? (url.tr.addedBy === ADDED_PROFILES ? TR_COPY.followedProfiles : (added.find((a) => a.key === url.tr.addedBy)?.label ?? url.tr.addedBy)) : TR_COPY.addedBy;
  const hlStories = hl.data ? hl.data.highlights.reduce((n, h) => n + h.media.length, 0) : 0;
  const countText =
    view === "profiles"
      ? TR_COPY.profilesCount(shownCards.length)
      : view === "types"
        ? at.types
          ? TR_COPY.typesCount(typeBlocksN)
          : ""
      : view === "library"
        ? (libKind === "highlights" ? hlStories : shown.length).toLocaleString("en-US")
        : feed.items
          ? TR_COPY.count(shown.length, url.tr.type)
          : "";

  const row2 =
    view === "profiles" ? (
      <>
        <Seg label={TR_COPY.network} opts={networkOpts(NETWORK_ORDER)} value={url.prof.network ?? "all"} onPick={(k) => setProf({ network: k === "all" ? null : (k as Platform) })} />
        {profRegions.length > 0 && <Seg label={TR_COPY.region} opts={regionOpts(profRegions)} value={url.prof.country ?? "all"} onPick={(k) => setProf({ country: k === "all" ? null : k })} />}
        <CharacterDrop chars={chars} value={url.prof.character} onPick={(id) => setProf({ character: id })} />
        {(profTypes.length > 0 || url.prof.accountType) && <TypeDrop types={profTypes} value={url.prof.accountType ?? null} onPick={(id) => setProf({ accountType: id })} />}
        <span className="sp" />
        <Count text={countText} />
      </>
    ) : view === "types" ? (
      <>
        <Seg label={TR_COPY.country} opts={countryOpts(typeCountries)} value={url.types.country ?? "all"} onPick={(k) => setTypes({ country: k === "all" ? null : k })} />
        <Drop label={typeChoice ? typeChoice.label : (url.types.model ?? TR_COPY.allModels)} avatar={typeChoice?.character ? typeChoice.avatar : false} chosen={!!url.types.model} title={TR_COPY.modelTip} control="model">
          {(close) => (
            <>
              <MenuRow
                on={!url.types.model}
                label={TR_COPY.allModels}
                data="all"
                onPick={() => {
                  setTypes({ model: null });
                  close();
                }}
              />
              {typeChoices.map((m) => (
                <MenuRow
                  key={m.key}
                  on={m.key === typeChoice?.key}
                  {...(m.character ? { avatar: m.avatar } : {})}
                  label={m.label}
                  data={m.key}
                  onPick={() => {
                    setTypes({ model: m.key });
                    close();
                  }}
                />
              ))}
            </>
          )}
        </Drop>
        {url.types.type && <TypeDrop types={typeList.map((t) => ({ id: t.id, name: t.name }))} value={url.types.type} onPick={(id) => setTypes({ type: id })} />}
        <TypeSearch value={typesQ} onChange={setTypesQ} />
        <span className="sp" />
        <Count text={countText} />
      </>
    ) : view === "library" ? (
      <>
        <Seg label={TR_COPY.library} opts={libOpts} value={libKind} onPick={(k) => setLib({ kind: k as LibKind })} />
        {libKind === "highlights" && <span className="hint">{TR_COPY.highlightsHint}</span>}
        <Seg label={TR_COPY.status} opts={statusOpts(todoN)} value={url.lib.status} onPick={(k) => setLib({ status: k as TrStatus })} />
        <CharacterDrop chars={chars} value={libCharId} onPick={(id) => setLib({ character: id })} />
        <span className="sp" />
        <Count text={countText} />
      </>
    ) : (
      <>
        <Seg label={TR_COPY.type} opts={typeOpts} value={url.tr.type} onPick={(k) => setTr({ type: k as TrType })} />
        {regions.length > 0 && <Seg label={TR_COPY.region} opts={regionOpts(regions)} value={url.tr.country ?? "all"} onPick={(k) => setTr({ country: k === "all" ? null : k })} />}
        <Seg label={TR_COPY.status} opts={statusOpts(todoN)} value={url.tr.status} onPick={(k) => setTr({ status: k as TrStatus })} />
        <Seg label={TR_COPY.network} opts={networkOpts(NETWORK_ORDER)} value={url.tr.network ?? "all"} onPick={(k) => setTr({ network: k === "all" ? null : (k as Platform) })} />
        <Drop label={tagsLabel} chosen={url.tr.tags.length > 0} title={TR_COPY.tagsTip} control="tags">
          {() => (
            <>
              <MenuRow on={url.tr.tags.length === 0} label={TR_COPY.allTags} data="all" onPick={() => setTr({ tags: [] })} />
              {tags.map((t) => (
                <MenuRow
                  key={t}
                  on={url.tr.tags.includes(t)}
                  label={`#${tagName(t).replace(/^#/, "")}`}
                  data={t}
                  onPick={() => setTr({ tags: url.tr.tags.includes(t) ? url.tr.tags.filter((x) => x !== t) : [...url.tr.tags, t] })}
                />
              ))}
            </>
          )}
        </Drop>
        <CharacterDrop chars={chars} value={url.tr.character} onPick={(id) => setTr({ character: id })} />
        <Drop label={addedLabel} chosen={!!url.tr.addedBy} title={TR_COPY.addedByTip} control="added_by">
          {(close) => (
            <>
              <MenuRow
                on={!url.tr.addedBy}
                label={TR_COPY.anyone}
                data="all"
                onPick={() => {
                  setTr({ addedBy: null });
                  close();
                }}
              />
              {added.map((a) => (
                <MenuRow
                  key={a.key}
                  on={url.tr.addedBy === a.key}
                  label={a.label}
                  data={a.key}
                  onPick={() => {
                    setTr({ addedBy: a.key });
                    close();
                  }}
                />
              ))}
            </>
          )}
        </Drop>
        <span className="sp" />
        <Count text={countText} />
      </>
    );
  const setBar = selOn && !phone && (
    <SetBar
      bar={bar}
      sheetOpen={sheetOn}
      price={setPrice}
      onSelectAll={selectAll}
      onClear={clearSel}
      onCopy={() => (setRecreateOpen(false), setCopyOpen(true))}
      extra={<SetSaveButton n={bar.rows.length} onClick={(r) => setSetSave(r)} />}
      copyN={reelSet.length}
      recreate={recreate}
      onDone={endSelect}
    />
  );

  const row1 =
    view === "library" && profile ? (
      <>
        <nav className="tr-crumb" aria-label={TR_COPY.breadcrumb}>
          <button type="button" className="back" onClick={toProfiles}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
            {libFrom === "types" ? TR_COPY.accountTypes : TR_COPY.crumbBack}
          </button>
          <span className="sl">/</span>
          {shownProfile?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="av" src={shownProfile.avatar_url} alt="" />
          ) : (
            <i className="av" />
          )}
          {(net === "instagram" || net === "tiktok") && (
            <span className="pf" role="img" aria-label={net === "tiktok" ? "TikTok" : "Instagram"}>
              <PlatformGlyph platform={net} size={15} sw={1.9} />
            </span>
          )}
          <span className="h">@{profile.handle}</span>
          {reelN !== null && postN !== null && <span className="st">{TR_COPY.crumbStats(reelN, postN)}</span>}
          {shownProfile?.account_types && <TypeTags types={shownProfile.account_types} onType={openType} />}
        </nav>
        {setBar}
      </>
    ) : (
      <>
        <div className="tr-seg" role="group" aria-label={TR_COPY.viewsAll}>
          {[
            { key: "reels", label: TR_COPY.trending },
            { key: "profiles", label: TR_COPY.profiles },
            { key: "types", label: TR_COPY.accountTypes },
          ].map((s) => (
            <button key={s.key} type="button" className={view === s.key ? "on" : undefined} aria-pressed={view === s.key} onClick={() => setView(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
        <span className="tr-meta">
          {view === "profiles"
            ? prof.profiles
              ? TR_COPY.profilesMeta(prof.profiles.length)
              : ""
            : view === "types"
              ? at.types
                ? TR_COPY.typesMeta(typesMeta.types, typesMeta.accounts)
                : ""
              : feed.items
                ? TR_COPY.meta(counts.tracked, counts.recreated)
                : ""}
        </span>
        {setBar}
      </>
    );

  // the phone's second bar + summary line (§8)
  const subBar =
    view === "library" ? (
      <>
        <Segmented
          items={libOpts.map((o) => ({ key: o.key, label: o.count !== null && o.count !== undefined ? `${o.label} · ${o.count}` : (o.label ?? "") }))}
          value={libKind}
          onChange={(k) => setLib({ kind: k as LibKind })}
          label={TR_COPY.library}
          size={32}
        />
        <span className="sp" />
      </>
    ) : (
      <>
        <Segmented
          items={[
            { key: "reels", label: TR_COPY.reels },
            { key: "profiles", label: TR_COPY.profiles },
            { key: "types", label: TR_COPY.accountTypes },
          ]}
          value={view}
          onChange={setView}
          label={TR_COPY.viewsAll}
          size={32}
        />
        <span className="sp" />
      </>
    );
  const summary =
    view === "profiles"
      ? prof.profiles
        ? TR_COPY.profilesMeta(prof.profiles.length)
        : ""
      : view === "types"
        ? at.types
          ? TR_COPY.typesMeta(typesMeta.types, typesMeta.accounts)
          : ""
      : view === "library"
        ? TR_COPY.libSummary(url.lib.status, libChar?.name ?? null, libKind === "highlights" ? hlStories : shown.length)
        : feed.items
          ? TR_COPY.summary(url.tr.status, trChar?.name ?? null, shown.length, url.tr.type)
          : "";

  const sheetBody: ReactNode =
    view === "profiles" ? (
      <>
        <SheetGroup label={TR_COPY.network}>
          <Seg phone label={TR_COPY.network} opts={networkOpts(NETWORK_ORDER)} value={url.prof.network ?? "all"} onPick={(k) => setProf({ network: k === "all" ? null : (k as Platform) })} />
        </SheetGroup>
        {profRegions.length > 0 && (
          <SheetGroup label={TR_COPY.region}>
            <Seg phone label={TR_COPY.region} opts={regionOpts(profRegions)} value={url.prof.country ?? "all"} onPick={(k) => setProf({ country: k === "all" ? null : k })} />
          </SheetGroup>
        )}
        <SheetGroup label={TR_COPY.character}>
          <CharacterChips chars={chars} value={url.prof.character} onPick={(id) => setProf({ character: id })} short={shortName} />
        </SheetGroup>
        {profTypes.length > 0 && (
          <SheetGroup label={TR_COPY.accountType}>
            <Chips
              filled
              data="account_type"
              opts={[{ key: "", label: TR_COPY.all }, ...profTypes.map((t) => ({ key: t.id, label: t.name }))]}
              on={(k) => (url.prof.accountType ?? "") === k}
              onPick={(k) => setProf({ accountType: k || null })}
            />
          </SheetGroup>
        )}
      </>
    ) : view === "types" ? (
      <>
        <SheetGroup label={TR_COPY.search}>
          <TypeSearch phone value={typesQ} onChange={setTypesQ} />
        </SheetGroup>
        <SheetGroup label={TR_COPY.country}>
          <Seg phone label={TR_COPY.country} opts={countryOpts(typeCountries)} value={url.types.country ?? "all"} onPick={(k) => setTypes({ country: k === "all" ? null : k })} />
        </SheetGroup>
        {typeChoices.length > 0 && (
          <SheetGroup label={TR_COPY.model}>
            <Chips
              filled
              data="model"
              opts={[{ key: "", label: TR_COPY.all }, ...typeChoices.map((m) => ({ key: m.key, label: m.label }))]}
              on={(k) => (typeChoice?.key ?? url.types.model ?? "") === k}
              onPick={(k) => setTypes({ model: k || null })}
            />
          </SheetGroup>
        )}
        {url.types.type && (
          <SheetGroup label={TR_COPY.accountType}>
            <Chips
              filled
              data="type"
              opts={[{ key: "", label: TR_COPY.all }, ...typeList.filter((t) => t.id === url.types.type).map((t) => ({ key: t.id, label: t.name }))]}
              on={(k) => (url.types.type ?? "") === k}
              onPick={(k) => setTypes({ type: k || null })}
            />
          </SheetGroup>
        )}
      </>
    ) : view === "library" ? (
      <>
        <SheetGroup label={TR_COPY.status}>
          <Seg phone label={TR_COPY.status} opts={statusOpts(todoN)} value={url.lib.status} onPick={(k) => setLib({ status: k as TrStatus })} />
        </SheetGroup>
        <SheetGroup label={TR_COPY.character}>
          <CharacterChips chars={chars} value={libCharId} onPick={(id) => setLib({ character: id })} short={shortName} />
        </SheetGroup>
      </>
    ) : (
      <>
        <SheetGroup label={TR_COPY.type}>
          <Seg phone label={TR_COPY.type} opts={typeOpts} value={url.tr.type} onPick={(k) => setTr({ type: k as TrType })} />
        </SheetGroup>
        {regions.length > 0 && (
          <SheetGroup label={TR_COPY.region}>
            <Seg phone label={TR_COPY.region} opts={regionOpts(regions)} value={url.tr.country ?? "all"} onPick={(k) => setTr({ country: k === "all" ? null : k })} />
          </SheetGroup>
        )}
        <SheetGroup label={TR_COPY.status}>
          <Seg phone label={TR_COPY.status} opts={statusOpts(todoN)} value={url.tr.status} onPick={(k) => setTr({ status: k as TrStatus })} />
        </SheetGroup>
        <SheetGroup label={TR_COPY.network}>
          <Seg phone label={TR_COPY.network} opts={networkOpts(NETWORK_ORDER)} value={url.tr.network ?? "all"} onPick={(k) => setTr({ network: k === "all" ? null : (k as Platform) })} />
        </SheetGroup>
        <SheetGroup label={TR_COPY.character}>
          <CharacterChips chars={chars} value={url.tr.character} onPick={(id) => setTr({ character: id })} short={shortName} />
        </SheetGroup>
        {tags.length > 0 && (
          <SheetGroup label={TR_COPY.tags}>
            <Chips
              data="tags"
              opts={tags.map((t) => ({ key: t, label: `#${tagName(t).replace(/^#/, "")}` }))}
              on={(k) => url.tr.tags.includes(k)}
              onPick={(k) => setTr({ tags: url.tr.tags.includes(k) ? url.tr.tags.filter((x) => x !== k) : [...url.tr.tags, k] })}
            />
          </SheetGroup>
        )}
        <SheetGroup label={TR_COPY.addedBy}>
          <Chips
            filled
            data="added_by"
            opts={[
              { key: "", label: TR_COPY.anyone },
              ...added.filter((a) => !/^profile:/i.test(a.key)),
              ...(added.some((a) => /^profile:/i.test(a.key)) ? [{ key: ADDED_PROFILES, label: TR_COPY.followedProfiles }] : []),
            ]}
            on={(k) => (url.tr.addedBy ?? "") === k}
            onPick={(k) => setTr({ addedBy: k || null })}
          />
        </SheetGroup>
      </>
    );

  const cols = TR_COLS[prefs.zoom] ?? TR_COLS[TR_COLS_DEFAULT];
  const body =
    view === "profiles" ? (
      prof.error && !prof.profiles ? (
        <Empty text={prof.error} onReload={prof.reload} />
      ) : (
        <ProfileCards cards={shownCards} onOpen={openLibrary} onType={openType} />
      )
    ) : view === "types" ? (
      at.error && !at.types ? (
        <Empty text={at.error} onReload={at.reload} />
      ) : !at.types ? null : at.types.length === 0 ? (
        <Empty text={TR_COPY.noTypes} />
      ) : typeBlocksN === 0 ? (
        <Empty text={TR_COPY.nothingMatches} />
      ) : (
        <AccountTypeList sections={typeSections} sectioned={!url.types.country} open={openSet} onToggle={toggleType} onOpen={openAccount} />
      )
    ) : view === "library" && libKind === "highlights" && profile ? (
      <div className="tr-hl">
        <TrendingHighlights handle={profile.handle} {...(net ? { network: net } : {})} tiktok={tiktok} state={hl} now={now} cols={cols} phone={phone} />
      </div>
    ) : feed.error && !feed.items ? (
      <Empty text={feed.error} onReload={feed.reload} />
    ) : feed.items && shown.length === 0 && !canMore ? (
      <Empty text={TR_COPY.nothing} />
    ) : (
      <TrendingReels
        rows={tiles}
        cols={cols}
        shape={phone ? "rows" : prefs.shape}
        phone={phone}
        openKey={openKey ? openKey.split("#")[0] : null}
        library={view === "library"}
        select={selOn}
        selected={selected}
        onOpen={setOpenKey}
        onToggle={onToggle}
        onHold={selKey ? holdSelect : undefined}
        onPaint={selKey ? paintPick : undefined}
        onDownload={(id) => void download(id)}
      />
    );

  return (
    <div className="tr-root" data-view={view} data-select={selOn ? "on" : undefined}>
      {phone ? (
        <div className={`tr-sub${view === "library" ? " lib" : ""}`}>{subBar}</div>
      ) : (
        <div className="tr-heads">
          <div className={`tr-h1${sheetOn ? " sheet" : ""}`}>{row1}</div>
          <div className="tr-h2">{row2}</div>
        </div>
      )}
      <div className="tr-scroll" ref={scroller} onScroll={onScroll}>
        {phone && selOn ? <PhoneSelSummary bar={bar} onSelectAll={selectAll} onDone={endSelect} /> : phone && summary && <div className="tr-count">{summary}</div>}
        {body}
      </div>
      {phone && sheet && (
        <FilterSheetFrame count={countText} onClose={() => setSheet(false)}>
          {sheetBody}
        </FilterSheetFrame>
      )}
      {phone && selOn && (
        <PhoneSelBar
          n={reelSet.length}
          all={bar.rows.length}
          ids={setIdsText(bar.rows)}
          price={setPrice}
          onClear={clearSel}
          onCopy={() => (setRecreateOpen(false), setCopyOpen(true))}
          extra={<PhoneSetSaveButton n={bar.rows.length} onClick={() => setSetSave(null)} />}
          {...(recreate?.primary ? { noIds: true, primary: <PhoneRecreateButton v={recreate.v} onClick={recreate.onClick} /> } : {})}
        />
      )}
      {selOn && setSave !== undefined && bar.rows.length > 0 && (
        <SavePicker
          mode={{ kind: "save", ids: bar.rows.map((r) => r.item.id), characterId: saveCharacterOf(bar.rows.map((r) => r.character?.id ?? null), char?.id ?? null) }}
          anchor={setSave}
          phone={phone}
          onClose={() => setSetSave(undefined)}
          onDone={(d) => {
            setSetSave(undefined);
            markSaved(bar.rows.map((r) => r.item.id));
            toast({ kind: "ok", title: SAVED_COPY.savedTo(d.folder.path), action: { label: SAVED_COPY.open, run: () => router.push(savedHref(d.folder.id)) } });
          }}
        />
      )}
      {sheetOn && copyOpen && (
        <CopySheet mode="set" reels={copyReels} placement="page" phone={phone} characterHint={char?.id ?? null} onClose={() => setCopyOpen(false)} onQueued={onQueued} onRemove={dropPick} />
      )}
      {sheetOn && recreateOpen && <RecreateSheet posts={rset.posts} skipped={rset.reels} phone={phone} characterHint={char?.id ?? null} onClose={() => setRecreateOpen(false)} onRan={onRecreated} />}
      {queuedToast && !selOn && <QueuedToast n={queuedToast.n} run={queuedToast.run} phone={phone} />}
      <Lightbox items={lbItems} openKey={selOn ? null : openKey} onOpen={setOpenKey} variant="trending" onDownload={onDownload} characterHint={char?.id ?? null} saved={lbSaved} />
    </div>
  );
}

/** Country: All · the codes (AT1 — the Region control's look, "All countries") */
const countryOpts = (codes: readonly string[]): SegOpt[] => [{ key: "all", label: TR_COPY.all, aria: TR_COPY.allCountries }, ...codes.map((c) => ({ key: c, label: c, aria: c }))];

/** Account type ▾ (AT1): All account types · each one (by name) */
function TypeDrop({ types, value, onPick }: { types: readonly { id: string; name: string }[]; value: string | null; onPick: (id: string | null) => void }) {
  const t = types.find((x) => x.id === value) ?? null;
  return (
    <Drop label={t ? t.name : value ? TR_COPY.accountType : TR_COPY.allAccountTypes} chosen={!!value} title={TR_COPY.accountTypeTip} control="account_type">
      {(close) => (
        <>
          <MenuRow
            on={!value}
            label={TR_COPY.allAccountTypes}
            data="all"
            onPick={() => {
              onPick(null);
              close();
            }}
          />
          {types.map((x) => (
            <MenuRow
              key={x.id}
              on={x.id === value}
              label={x.name}
              data={x.id}
              onPick={() => {
                onPick(x.id);
                close();
              }}
            />
          ))}
        </>
      )}
    </Drop>
  );
}

function Empty({ text, onReload }: { text: string; onReload?: () => void }) {
  return (
    <div className="tr-empty">
      <span>{text}</span>
      {onReload && (
        <button type="button" onClick={onReload}>
          {TR_COPY.reload}
        </button>
      )}
    </div>
  );
}
