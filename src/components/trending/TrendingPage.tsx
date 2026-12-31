"use client";

// Trending — the hub. Read-only toward the agency (no Add / Follow / Remove); Done / Retire per character stay the
// lightbox's. Desktop: the page never scrolls — the grid scrolls inside; header row 1 = Trending ∣ Profiles + the meta
// (a library's crumb instead), the set bar at its right end; header row 2 = the filter row.
// Every filter lives in the URL (reference-data/trending-filters.json) — `type country status network tag… character
// added_by`; Profiles `view=profiles&network&country&character`; a library `profile=…[&network][&kind][&status]&character`;
// All content (TH-AC1 — the Followed profiles tab's other side, TrendingContent.tsx) `view=content&network&country[&kind]
// [&status]&character[&sort][&window]`: every Reels (or post) of the followed profiles shown, one library grid, read page by
// page from GET /api/trending/profiles/feed (useAllContent); the switch's side is kept per browser too (rs.trending.followed).
// A filter click rewrites the URL in place (history.replaceState — instant, no server round trip; Back leaves Trending,
// not each click); a view change pushes. The shape / size (rs.trending.shape / rs.trending.cols) and the last character
// used (rs.trending.character; the URL's `character` wins when it names one) are per browser.
// The data (OP6, 2026-12-07): the Trending tab = the server's view of its filters (useTrendingView — every tile the
// filters leave in order, 60 at first, 100 more as the scroller nears its end, the Lightbox nears the held end or Select
// mode starts; the header's and the filter row's numbers computed there with this page's own functions); the held tiles
// are filtered again here with the same rule. A library reads 1,000 by itself (useTrending), more on scroll. Queued /
// Done come from `item.copies` and our marks.
// Phone (≤ 700 px): a 44 px second bar, the summary line, 2-up tiles, the filter as a tall sheet; a library is a pushed
// screen.
// Select mode: the hover box on a pickable tile, a 450 ms hold (useHold) or an 8 px paint enters it; a tile click
// toggles; a reel a filter hides stays selected (`3 selected · 1 hidden`); the empty set, Done, Esc or Clear leave it.
// Another view leaves the mode. A library selects on its Reels AND its Posts (one selection per library); Highlights and
// Profiles have no mode. The set bar (TrendingSelect) has Save to…, Download, Copy ids, `Do in the Studio` (opens the
// Studio panel → /studio/wan?reels=…&for=&src=trending) and, in a library, Recreate (RecreateSheet, Qwen).
// A save patches the loaded items' `saved` count at once (the tiles' bookmark); the next read brings it from saved_items.
// ST1 (2026-12-01): the Hub is also the Studio's right side (`TrendingHub` with `embed`): its query (the same filters and
// views) lives in the Studio, not the URL (`TrQuery`); no page shell there (view tools, pushed strip, tab bar, ambient);
// a library's Posts are a tile per slide too; the host wraps each tile's media (a drag into its bar, +) and adds Put in
// the bar to the lightbox and to Select mode; 6 across; more is read as the Studio's pane scrolls. Outside Select a drag
// there is the bar's; in Select mode it paints like /trending (DS1: the host's drag is off while `select`). /trending is
// unchanged.

import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Lightbox, { type LbItem } from "@/components/lightbox/Lightbox";
import CompareLightbox from "@/components/lightbox/CompareLightbox";
import type { LbContent } from "@/components/contentMenu/registry";
import { barOfItem, stillOf } from "@/components/studio/play/source/trending/model";
import { toast } from "@/components/ui/feedback";
import AddTrendsDialog, { ADD_COPY } from "@/components/trending/AddTrendsDialog";
import { SAVED_COPY } from "@/lib/saved/model";
import { downloadUrl } from "@/lib/download";
import { typeChoiceOf, typeChoicesOf, typeIdsOf, typeKeyOf } from "@/lib/trending/typeChoices";
import type { TrendingCopiedFile, TrendingItem, TrendingProfile } from "@/lib/trending/types";
import { FilterTool, ShapeZoomTools, SoundTool, ViewToolsView, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { selectModeOn } from "@/lib/ui/useHold";
import { useScrollPlace } from "@/lib/ui/useScrollPlace";
import SavePicker from "@/components/saved/SavePicker";
import { savedHref, type LbSaved } from "@/components/saved/SaveRows";
import { onUnsaved, postTargetsOf, postsOf, unsaveNow } from "@/components/saved/unsave";
import { saveCharacterOf } from "@/components/saved/savedView";
import { clearInputs } from "@/components/trending/copy/useCopyData";
import { ActionSetBar, PhoneActionBar, PhoneSelSummary, ToolsTrending, useTrendingDownload } from "@/components/trending/TrendingSelect";
import { countWordsOf, setShapeOf } from "@/components/trending/panel/panelModel";
import RecreateSheet from "@/components/trending/RecreateSheet";
import { RC_COPY, libraryPick, recreateSetOf } from "@/components/trending/recreateModel";
import { useAmbient } from "@/components/shell/Ambient";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import type { PushedStripProps } from "@/components/shell/PhoneStrip";
import Segmented from "@/components/shell/Segmented";
import { useIsPhone } from "@/lib/useIsPhone";
import { useAllContent, useTrendingMeta } from "@/components/trending/useTrending";
import { useTrendingView } from "@/components/trending/useTrendingView";
import { shortOfScreen, wantsWhole } from "@/components/trending/viewModel";
import { ContentBar, ContentSheet, FollowedSwitch, ProfileChip } from "@/components/trending/TrendingContent";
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
  TypeDrop,
  typeChipOpts,
  SortChips,
  SortDrop,
  networkOpts,
  regionOpts,
  type SegOpt,
} from "@/components/trending/TrendingFilter";
import { useDoneMarks, useOurCharacters } from "@/components/trending/useTrendingContext";
import { useNow } from "@/components/trending/useNow";
import {
  ADDED_PROFILES,
  FOLLOWED_MODE_KEY,
  NETWORK_ORDER,
  TR_COLS,
  TR_COLS_DEFAULT,
  DEFAULT_SORT,
  TR_COPY,
  addedChoices,
  agencyIndex,
  characterOfProfile,
  contentChipOf,
  contentFeedSearch,
  contentRows,
  contentSearch,
  contentSortOf,
  tileSortOf,
  countsOf,
  followedModeOf,
  libraryFromContent,
  toContentSearch,
  toProfilesSearch,
  feedReadOf,
  filterBadge,
  filterRows,
  tileFlagOf,
  withOfmTile,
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
  typeCountryOf,
  typeBlocksOf,
  typesMetaOf,
  typesSearch,
  readTrUrl,
  reelRowsOf,
  regionsOf,
  selectAllOf,
  setBarOf,
  slideRowsOf,
  lbKeyOfRow,
  setIdsText,
  shortName,
  regionFlag,
  tileOf,
  setPickOf,
  toggleOf,
  topTags,
  trSearch,
  trSortOf,
  libViewSearch,
  type AccountCard,
  type TypeBlock,
  type ContentChip,
  type ContentFilters,
  type ContentItemKeyed,
  type FollowedMode,
  type LibFilters,
  type LibKind,
  type OurCharacter,
  type Platform,
  type ProfFilters,
  type ReelRow,
  type TrFilters,
  type TrType,
  type TypeFilters,
} from "@/components/trending/trendingModel";
import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/videoEditor/retouch.css"; // the lightbox's video retouch (LE2)
import "@/components/trending/trending.css";
import "@/components/ui/hoverTip.css"; // TT1: the ↗ / ↘ badge's tier on hover (ui/HoverTips)
import HoverTips from "@/components/ui/HoverTips";
import { useStableCallback, useStableRows } from "@/components/ui/useStable";
import "@/components/trending/panel/panel.css";
import { SWAP_DO, swapHandoffHref } from "@/lib/characterSwap/video";
import { useOriginalUses } from "@/components/originals/useOriginalUses";
import { DoneTag, UsesBadge, useOriginalBox } from "@/components/originals/OriginalBox";
import { runsFor, runsOf } from "@/lib/originals";
import { postKeyOfItem } from "@/lib/trending/postKey";
import { TRENDING_CHAR_KEY, TRENDING_COLS_KEY, TRENDING_SHAPE_KEY } from "@/lib/early/trendingEarly";

// (SP-W5 14: the early boot reads the same two to count the first screen's tiles)
const SHAPE_KEY = TRENDING_SHAPE_KEY;
const COLS_KEY = TRENDING_COLS_KEY;
/** ST1: Select mode's action in the Studio */
const ST_PUT = (n: number) => `Put ${n} in the bar`;
const CHAR_KEY = TRENDING_CHAR_KEY;
/** the Lightbox reads the Trending tab's next tiles when it steps this close to the held end (OP6) */
const LB_AHEAD = 4;
/** All content reads on by itself up to this many (the first page 48, then 100 a page), more on scroll. While the
 *  filters leave fewer than a page's worth (CONTENT_MIN) it reads CONTENT_FILL rows further by itself — never the whole
 *  feed: past that the "Search further" row reads on, the same step a press */
const CONTENT_CAP = 300;
const CONTENT_MIN = 48;
const CONTENT_FILL = 500;

const keep = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // not kept (a private window)
  }
};

type Prefs = { shape: "rows" | "square"; zoom: number; lastChar: string | null; followed: FollowedMode };
/** Select mode: the list it selects in (`key`) and the picked rows by id (kept as picked, so a Type switch that reloads
*  the list does not drop them) */
type SelState = { key: string; picks: ReadonlyMap<string, ReelRow> };
const NONE: ReadonlySet<string> = new Set();
/** OP3: a grid row as built here — All content's profile chip kept as data, so the row's signature covers it */
type SharedTile = GridRow & { chip?: ContentChip; og?: string };
const tileIdOf = (r: SharedTile) => r.id;
/** everything a tile draws from its row (the `under` element is built from `chip`, its handler stable) */
const tileSigOf = (r: SharedTile) => JSON.stringify([r.t, r.media, r.pics ?? null, r.pick ?? null, r.chip ?? null, r.og ?? null]);

/** ST1: where the Hub's query lives — the page's URL (/trending), or the host's own state (the Studio): `replace` a
 *  filter in place, `push` another view */
export type TrQuery = { qs: string; replace: (q: string) => void; push: (q: string) => void };
/** ST1: the Hub inside another page (the Studio's right side); an item and a slide (0-based) is one picture or reel */
export type HubEmbed = {
  /** a tile's media wrapped by the host (a drag into its bar, +); `select`: Select mode is on — a drag paints the
   *  selection then, so the host's own drag must stay off */
  wrap: (item: TrendingItem, slide: number, media: ReactNode, select: boolean) => ReactNode;
  /** the host's action in the lightbox's top row, for the slide on show */
  lbAction?: (item: TrendingItem, slide: number) => ReactNode;
  /** Select mode's own action there: the selected tiles, in the grid's order, into the host's bar */
  putAll?: (picks: readonly { item: TrendingItem; slide: number }[]) => void;
  /** OG2: the character picked in the host (the Studio) — a tile she has outputs from says "Done by <her>" */
  character?: { id: string; name: string } | null;
  /** OP3 / TR-9: false while the host shows another source — no poll, no read-ahead (what is loaded stays) */
  active?: boolean;
};
/** a lightbox key → its item's id and slide (`<id>#<n>`, 0-based — lbItemOf's) */
const keyParts = (key: string): { id: string; slide: number } => {
  const [id, n] = key.split("#");
  return { id, slide: Number(n) > 0 ? Number(n) : 0 };
};

/** /trending: the Hub on the page's URL — a filter rewrites it in place, a view is pushed */
export default function TrendingPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // the tile previews' flag (`tile=ofm` / `tile=mix`) rides along every rewrite — it lives only in the URL
  const tileFlag = tileFlagOf(params);
  const to = (q: string) => {
    const n = withOfmTile(q, tileFlag);
    return `${pathname}${n ? `?${n}` : ""}`;
  };
  const q: TrQuery = {
    qs: params.toString(),
    // null state, as Next's docs say: a state carrying Next's own marker (__NA) is taken as Next's call and never syncs
    // useSearchParams
    replace: (n) => window.history.replaceState(null, "", to(n)),
    push: (n) => router.push(to(n), { scroll: false }),
  };
  return <TrendingHub q={q} />;
}

export function TrendingHub({ q, embed }: { q: TrQuery; embed?: HubEmbed }) {
  const router = useRouter();
  const qs = q.qs;
  const phone = useIsPhone();
  const now = useNow(60_000);
  const uses = useOriginalUses();
  const ogBox = useOriginalBox();

  // the per-browser choices (read after mount — the server and the hydration pass draw the defaults)
  const [prefs, setPrefs] = useState<Prefs>({ shape: "rows", zoom: TR_COLS_DEFAULT, lastChar: null, followed: "profiles" });
  // SP-W5 6: the views' keys wait for these (the kept character is in the key): no first read for the wrong character,
  // and a document load's early read (lib/early/trendingEarly.ts) is asked for the key it read
  const [prefsRead, setPrefsRead] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const z = Number(localStorage.getItem(COLS_KEY) ?? NaN);
        const c = localStorage.getItem(CHAR_KEY);
        setPrefs({
          shape: localStorage.getItem(SHAPE_KEY) === "square" ? "square" : "rows",
          zoom: Number.isInteger(z) && z >= 0 && z < TR_COLS.length ? z : TR_COLS_DEFAULT,
          lastChar: c && c !== "all" ? c : null,
          followed: followedModeOf(localStorage.getItem(FOLLOWED_MODE_KEY)),
        });
      } catch {
        // the defaults
      }
      setPrefsRead(true);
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
  // Add trends by link (Trend Hub, as the person — AddTrendsDialog)
  const [addOpen, setAddOpen] = useState(false);

  // the data. OP6: the Trending tab = the server's view of its filters (useTrendingView — the tiles in order, read on
  // scroll, and the numbers); it stays held behind Profiles, a library and All content, so the way back is instant
  const libKind: LibKind = url.lib.kind;
  const active = embed?.active ?? true;
  const trView = useTrendingView(view === "reels" && prefsRead ? trSearch(url.tr) : null, active && view === "reels");
  // OP6 PR 3: a followed profile's library = its view too (no poll, as before; highlights are read apart)
  const libView = useTrendingView(view === "library" && prefsRead && profile && libKind !== "highlights" ? libViewSearch(profile, url.lib, url.characterGiven) : null, active && view === "library", { live: false });
  /** the server's view on screen (the Trending tab, a library) — null for All content and the cards */
  const vw = view === "reels" ? trView : view === "library" && libKind !== "highlights" ? libView : null;
  // TH-AC1: All content's list (the Trending view stays held behind it, as behind the Profiles cards)
  const isContent = view === "content";
  const contentKey = isContent ? contentFeedSearch(url.content) : null;
  const content = useAllContent(contentKey);
  const feed = isContent ? content : view === "library" ? libView : trView;
  /** the Trending tab's numbers come from the server (null elsewhere — All content counts what it holds) */
  const sum = view === "reels" ? trView.summary : null;
  /** a library's: its To do count and its tiles (PR 3) */
  const { meta } = useTrendingMeta();
  // (OP3 / TR-8: re-read on a return to the tab only where the cards are listed — elsewhere the names serve as read)
  const prof = useProfiles(true, view === "profiles" || isContent);
  // the account types — read while their scope is open (the server syncs first when its copy is > 10 min old)
  const at = useAccountTypes(view === "types");
  // the search as typed (null = the URL's); the filter reads it at once, the URL follows in place
  const [qDraft, setQDraft] = useState<string | null>(null);
  const typesQ = qDraft ?? url.types.q;
  const typeF: TypeFilters = { ...url.types, q: typesQ };
  // US1 (2026-12-17 — Bartolic: "we should be able to search in trendinghub-studio the usernames"): Profiles' search,
  // the same way (the page and the Studio's Trending alike — the query is the host's)
  const [profQDraft, setProfQDraft] = useState<string | null>(null);
  const profQ = profQDraft ?? url.prof.q ?? "";
  const profF: ProfFilters = { ...url.prof, q: profQ };
  // the blocks opened by hand; the one a tag named (?type=) opens by itself
  const [openTypes, setOpenTypes] = useState<ReadonlySet<string>>(new Set());
  const [closedUrlTypes, setClosedUrlTypes] = useState<ReadonlySet<string>>(new Set());
  // where a library was opened from (its crumb goes back there)
  const [libFrom, setLibFrom] = useState<"profiles" | "types" | "content">("profiles");
  // All content opened from an account type's block (its « All content »): the row's crumb back to Account types
  const [contentFrom, setContentFrom] = useState<"types" | null>(null);
  const chars = useOurCharacters();
  const marks = useDoneMarks();
  const index = useMemo(() => agencyIndex(chars), [chars]);
  const shownProfile: TrendingProfile | null = profile
    ? ((prof.profiles ?? []).find((p) => p.handle === profile.handle && (!profile.network || p.network === profile.network)) ?? null)
    : null;
  const net = profile?.network ?? shownProfile?.network;
  const tiktok = net === "tiktok";
  const hl = useHighlights(view === "library" && profile && !tiktok ? { handle: profile.handle, ...(net ? { network: net } : {}) } : null);

  // a library and All content read on by themselves up to their cap (their counts and filters see what is held); the
  // Trending tab never reads ahead (OP6: its numbers are the server's) — more on scroll only
  const cap = isContent ? CONTENT_CAP : 0;
  const loaded = feed.items?.length ?? 0;
  const { loadMore } = feed;
  const canMore = !!feed.items && feed.hasMore && !feed.loadingMore && !feed.reloading && !feed.error;
  // All content: how far "Search further" has let this list read (kept per list — another list starts at the default)
  const [searched, setSearched] = useState<{ key: string; upTo: number } | null>(null);

  const charOf = useCallback((id: string | null): OurCharacter | null => (id ? (chars.find((c) => c.id === id) ?? null) : null), [chars]);
  // a library opened without a character in the URL: the profile's own For character (the whole profile is for one),
  // else the last used
  const profileChar = useMemo(() => (shownProfile ? characterOfProfile(shownProfile, index) : null), [shownProfile, index]);
  // (PR 3: the server read the view for the same rule — the character it used wins, so the held tiles re-filter alike)
  const libCharId = url.characterGiven ? url.lib.character : (libView.character ?? profileChar?.id ?? url.lib.character);
  const trChar = charOf(url.tr.character);
  const libChar = charOf(libCharId);
  const contentChar = charOf(url.content.character);

  const tagName = useCallback((slug: string) => meta?.tags.find((t) => t.slug === slug)?.name ?? slug, [meta]);
  // the saves made here, on top of the loaded items' own `saved` counts (the tiles' bookmark at once)
  const [localSaved, setLocalSaved] = useState<Record<string, number>>({});
  // UN1 (2026-12-17): the reels unsaved here (the one-click Unsave) — no bookmark, until a save here marks them again
  const [localUnsaved, setLocalUnsaved] = useState<ReadonlySet<string>>(() => new Set());
  const items = useMemo(() => {
    const loaded = feed.items ?? [];
    if (!Object.keys(localSaved).length && !localUnsaved.size) return loaded;
    return loaded.map((it) => (localUnsaved.has(it.id) ? (it.saved ? { ...it, saved: 0 } : it) : localSaved[it.id] && !(it.saved && it.saved >= localSaved[it.id]) ? { ...it, saved: localSaved[it.id] } : it));
  }, [feed.items, localSaved, localUnsaved]);
  // SV1 audit (2026-12-05): a save the route answered as NEW adds a folder to the bookmark ("Saved in 2 folders",
  // docs/SAVED.md); `added` unknown (a picture, a set only partly new) keeps "at least saved"
  const loadedSaved = useMemo(() => new Map((feed.items ?? []).map((it) => [it.id, it.saved ?? 0])), [feed.items]);
  const localUnsavedRef = useRef(localUnsaved);
  useEffect(() => {
    localUnsavedRef.current = localUnsaved;
  }, [localUnsaved]);
  const markSaved = useCallback(
    (ids: readonly string[], added?: boolean) => {
      setLocalUnsaved((u) => (ids.some((id) => u.has(id)) ? new Set([...u].filter((x) => !ids.includes(x))) : u));
      setLocalSaved((m) => {
        const n = { ...m };
        for (const id of ids) {
          // UN1: a reel unsaved here starts again from one folder
          const was = localUnsavedRef.current.has(id) ? 0 : Math.max(n[id] ?? 0, loadedSaved.get(id) ?? 0);
          n[id] = added ? was + 1 : Math.max(1, was);
        }
        return n;
      });
    },
    [loadedSaved],
  );
  // UN1: unsaved here → no bookmark; its Undo → the bookmark back as it was
  const markUnsaved = useCallback((id: string, back: boolean) => {
    setLocalUnsaved((u) => (back ? (u.has(id) ? new Set([...u].filter((x) => x !== id)) : u) : u.has(id) ? u : new Set([...u, id])));
    if (!back) setLocalSaved((m) => (id in m ? Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)) : m));
  }, []);
  const lbSaved = useMemo<LbSaved>(() => ({ onSaved: (ids, _folder, added) => markSaved(ids, !!added && added >= ids.length), onUnsaved: markUnsaved }), [markSaved, markUnsaved]);
  // …and an Unsave from anywhere else on the page (the right-click menu)
  useEffect(() => onUnsaved((n) => postsOf(n.ids).forEach((id) => markUnsaved(id, n.back))), [markUnsaved]);
  // UN1 (2026-12-17, Bartolic: "one click to unsave"): a saved tile's one-click Unsave — the post and every picture of it
  // out of every folder (Undo in the toast)
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const gridUnsave = useCallback(
    (id: string) => {
      const it = itemsRef.current.find((x) => x.id === id);
      markUnsaved(id, false);
      void unsaveNow({ ids: postTargetsOf(id, it?.media?.length) }, { onUndone: () => markUnsaved(id, true) }).then((ok) => {
        if (!ok) markUnsaved(id, true);
      });
    },
    [markUnsaved],
  );
  const [setSave, setSetSave] = useState<DOMRect | null | undefined>(undefined);
  const [saveNote, setSaveNote] = useState(false); // SN1: that picker opened on its note
  // HD1: what was made from each tile (its ✦ badge), as the server read it with the view — Status' Done reads it
  const made = feed.made;
  const rows = useMemo(() => reelRowsOf(items, chars, prof.profiles, marks, made), [items, chars, prof.profiles, marks, made]);
  // OP3 (2026-12-07): the React Compiler is NOT installed — the derived lists below are memoized by hand, the rows the
  // grid draws keep their identity while their tile is unchanged (useStableRows) and every handler the grid gets is
  // stable, so a state the tiles do not show (the lightbox, a menu, Select's set, a poll that changed one reel) redraws
  // only the tiles it touches, never all of them
  // TO1: a list the server ordered (feed.sorted = the Sort asked) is shown in that order — filtered, never re-sorted.
  // OP6: the Trending tab's tiles always come in their final order (the view ordered and filtered them on the server);
  // the page filters the held ones again with the same rule, so a filter click narrows at once and a tile a local change
  // took out (a save, the marks re-read) leaves before the next answer
  const presorted = !!vw;
  // TH-AC1: All content — the server's order when it is the Sort asked, Status / window filtered here
  const contentPresorted = isContent && !!content.sorted && content.sorted === contentSortOf(url.content.kind, url.content.sort);
  const shown: ReelRow[] = useMemo(
    () =>
      isContent
        ? contentRows(rows, url.content, contentChar, contentPresorted)
        : view === "library"
          ? libRows(rows, { ...url.lib, character: libCharId, ...(libKind === "highlights" ? { sort: "newest" as const } : {}) }, libChar, presorted && libKind !== "highlights")
          : filterRows(rows, url.tr, trChar, presorted),
    [rows, isContent, view, url.content, url.lib, url.tr, contentChar, contentPresorted, libCharId, libKind, libChar, presorted, trChar],
  );
  const shownIds = useMemo(() => new Set(shown.map((r) => r.item.id)), [shown]);
  const char = view === "library" ? libChar : isContent ? contentChar : trChar;
  // Read on by itself — ONE decision (feedReadOf), so one request a page: the first read up to the cap; All content also
  // while its filters leave less than a page (To do over a list mostly done), but only CONTENT_FILL rows further. Past
  // that it is the "Search further" row that reads on, never the scroll or the end seen.
  const thin = isContent && shown.length < CONTENT_MIN;
  const fillTo = searched && searched.key === contentKey ? searched.upTo : CONTENT_CAP + CONTENT_FILL;
  const read = feedReadOf({ canMore, hasMore: feed.hasMore, ready: !!feed.items, failed: !!feed.error, loaded, cap, thin, fillTo });
  // (an effect event: `loadMore` is a new function every render — as a dependency it asked again on every render; the
  // one reading effect is below the grid's columns, which it also follows)
  const readOn = useEffectEvent(() => loadMore());
  const moreAtEnd = read.atEnd && (view === "reels" || view === "library" || isContent);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (moreAtEnd && el.scrollTop + el.clientHeight > el.scrollHeight - MORE_AHEAD) loadMore();
  };

  const searchFurther = () => {
    if (contentKey) setSearched({ key: contentKey, upTo: loaded + CONTENT_FILL });
  };
  // the Trending tab's Carousels: every slide its own tile, picked by itself (`<id>#<n>`) — the grid's rows and the pool
  // Select looks a tile up in
  // (ST1: in the Studio a library's Posts too — every slide can go into its bar)
  const slideView = (view === "reels" && url.tr.type === "carousel") || (!!embed && view === "library" && libKind === "posts");
  const gridRows = useMemo(() => (slideView ? slideRowsOf(shown) : shown), [slideView, shown]);
  const pool = useMemo(() => (slideView ? slideRowsOf(rows) : rows), [slideView, rows]);

  // ── Select mode ──
  // a library selects on its Reels and its Posts (one selection — the key ignores the tab); Highlights: no mode
  // All content selects as a library does (one selection over its Reels and Posts)
  const libSel = (view === "library" && !!profile && libKind !== "highlights") || isContent;
  const selKey = isContent ? "content" : view === "library" && profile ? (libSel ? `lib|${profile.handle}|${profile.network ?? ""}` : null) : view === "reels" ? "reels" : null;
  // the Trending tab picks what a library picks — a reel with its video, a post whose slide 1 is a picture
  const pick = libraryPick;
  const [selState, setSelState] = useState<SelState | null>(null);
  // the empty set leaves the mode
  const selOn = !!selState && !!selKey && selState.key === selKey && selectModeOn(selState.picks);
  const picks = selOn ? selState.picks : null;
  const selected: ReadonlySet<string> = useMemo(() => (picks ? new Set(picks.keys()) : NONE), [picks]);
  const [recreateOpen, setRecreateOpen] = useState(false);
  const sheetOn = selOn && recreateOpen;
  // the set bar follows the rule and opens the Studio panel (open / collapsed — null = not opened yet)
  const [panel, setPanel] = useState<"open" | "collapsed" | null>(null);
  const panelOpen = selOn && panel === "open";
  // the picked rows as loaded now (fresh marks), else as picked (a reloaded list)
  const rowIds = new Set(pool.map((r) => r.item.id));
  const bar = setBarOf(selected, picks ? [...pool, ...[...picks.values()].filter((r) => !rowIds.has(r.item.id))] : [], gridRows, pick);
  // Recreate takes a library's posts (Qwen 2.1 — its own sheet, priced there); the panel takes the whole set
  const rset = recreateSetOf(libSel ? bar.rows : []);
  const shape = setShapeOf(bar.rows);
  const tdl = useTrendingDownload();
  const openRecreate = () => {
    setPanel(null);
    setRecreateOpen(true);
  };
  // BK1: the set's reels go to the Video Studio's Character swap (one run per reel); the character is the set's own
  // when every reel shares one, else the page's Character filter
  const reelIds = shape.entries.filter((e) => e.kind === "reel").map((e) => e.id);
  const openSwap = () => {
    if (!reelIds.length) return;
    const forId = saveCharacterOf(bar.rows.map((r) => r.character?.id ?? null), char?.id ?? null);
    setSelState(null);
    setRecreateOpen(false);
    setPanel(null);
    router.push(swapHandoffHref(reelIds, forId));
  };
  const endSelect = () => {
    setSelState(null);
    setRecreateOpen(false);
    setPanel(null);
  };
  // the set sheet's kept inputs end with the mode, however it ends (Done / Select, another view, after Queue)
  useEffect(() => {
    if (!selOn) clearInputs("set");
  }, [selOn]);
  const onToggle = (id: string) => {
    const r = pool.find((x) => x.item.id === id);
    setSelState((s) => {
      if (!s || !r) return s;
      const ids = toggleOf(new Set(s.picks.keys()), id);
      const m = new Map(s.picks);
      if (ids.has(id)) m.set(id, r);
      else m.delete(id);
      return { ...s, picks: m };
    });
  };
  // a hold on a pickable tile — the mode on, that tile picked (false: not taken, the release clicks as usual)
  const holdSelect = (id: string) => {
    const r = pool.find((x) => x.item.id === id);
    if (!selKey || !r || !pick(r)) return false;
    setOpenKey(null);
    setRecreateOpen(false);
    setPanel(null);
    setSelState({ key: selKey, picks: new Map([[id, r]]) });
  };
  // a paint over a tile — set in or out (the mode is on: the paint's first tile went through the hold's own action;
  // a paint that empties the set ends it)
  const paintPick = (id: string, value: boolean) => {
    const r = pool.find((x) => x.item.id === id);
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
      const ids = selectAllOf(new Set(s.picks.keys()), gridRows, pick);
      const m = new Map(s.picks);
      for (const r of gridRows) if (ids.has(r.item.id) && !m.has(r.item.id)) m.set(r.item.id, r);
      return { ...s, picks: m };
    });
  // Clear empties the set — and the empty set leaves the mode
  const clearSel = endSelect;
  // after Run — the sheet closes, the mode ends, the toast points at the batch in History
  const onRecreated = (a: { runId: string; n: number }) => {
    endSelect();
    toast({ kind: "ok", title: RC_COPY.toast(a.n), action: { label: RC_COPY.toastOpen, run: () => router.push(`/history?run=${encodeURIComponent(a.runId)}`) } });
  };
  // Esc closes the Recreate sheet (a menu or the Library window inside it takes its own Esc first, in capture); the
  // Studio panel collapses to its bar (its picks stay)
  useEffect(() => {
    if (!sheetOn && !panelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[data-save-picker]")) {
        setRecreateOpen(false);
        setPanel((p) => (p === "open" ? "collapsed" : p));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOn, panelOpen]);
  // Esc leaves the mode (a sheet takes its own Esc first — it collapses, the mode stays)
  useEffect(() => {
    if (!selOn || sheetOn || panelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[data-save-picker]")) setSelState(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selOn, sheetOn, panelOpen]);
  // the phone: the tab bar hides while the mode's action bar is up (HubShell, below — not in the Studio)

  const libraryTiles = view === "library" || isContent;
  // OG1 / OG2 over a tile's media: which runs used it (and hers), keyed so a tile redraws only when its own badge changes
  const her = embed?.character ?? null;
  const wrapSelect = !!embed && selOn;
  const postOf = useMemo(() => new Map(rows.map((r) => [r.item.id, r.item] as const)), [rows]);
  const pictureOf = useCallback(
    (r: ReelRow | undefined): { item: TrendingItem; slide: number } | null => {
      const item = r ? (r.slideOf ? postOf.get(r.slideOf.post) : r.item) : null;
      return r && item ? { item, slide: r.slideOf?.index ?? 0 } : null;
    },
    [postOf],
  );
  const ogOf = useCallback(
    (r: ReelRow) => {
      const p = pictureOf(r);
      if (!p) return null;
      const n = !r.slideOf && p.item.type === "carousel" && p.item.media.length > 1 ? null : p.slide;
      // UB1: by the post too — the same reel's Trending-tab copy and its library item count each other's runs
      const runs = runsOf(uses, p.item.id, n, postKeyOfItem(p.item));
      return { p, n, runs, hers: her ? runsFor(uses, runs, her.id) : [] };
    },
    [pictureOf, uses, her],
  );
  const ogSigOf = useCallback((r: ReelRow) => {
    const o = ogOf(r);
    return o ? `${o.runs.join(",")}|${o.hers.join(",")}|${her?.name ?? ""}|${wrapSelect ? 1 : 0}` : "";
  }, [ogOf, her, wrapSelect]);
  const openContentChip = useStableCallback(openFromContent);
  const builtTiles = useMemo(
    () =>
      gridRows.map((r): SharedTile => {
        const chip = isContent ? contentChipOf(r.item as TrendingItem & ContentItemKeyed, content.profiles) : null;
        return {
          id: r.item.id,
          t: tileOf(r, char, chars, { phone, library: libraryTiles }),
          media: r.item.media[0] ? { kind: r.item.media[0].kind, url: r.item.media[0].url, poster_url: r.item.media[0].poster_url } : null,
          // CB-NAV: a whole carousel post flips through its slides on the tile (a slide row is one picture already)
          ...(!r.slideOf && r.item.type === "carousel" && r.item.media.length > 1
            ? { pics: r.item.media.map((m) => ({ kind: m.kind, url: m.url, poster_url: m.poster_url })) }
            : {}),
          pick: pick(r),
          // TH-AC1: whose library the card is listed under — a click opens it
          ...(chip ? { under: <ProfileChip chip={chip} onOpen={openContentChip} />, chip } : {}),
          // what wrapMedia draws over the media (OG1's uses, OG2's Done by, the host's Select), so the row changes with it
          og: ogSigOf(r),
        };
      }),
    [gridRows, isContent, content.profiles, char, chars, phone, libraryTiles, pick, openContentChip, ogSigOf],
  );
  const tiles = useStableRows(builtTiles, tileIdOf, tileSigOf);
  // the grid's handlers: one function each for the page's life (they read the latest rows when called)
  // (CB-NAV: a carousel tile opens at the slide it shows)
  const gridOpen = useStableCallback((id: string, slide?: number) => setOpenKey(slideView ? lbKeyOfRow(gridRows.find((r) => r.item.id === id) ?? rows[0]!) : slide ? `${id}#${slide}` : id));
  const gridToggle = useStableCallback(onToggle);
  const gridHold = useStableCallback(holdSelect);
  const gridPaint = useStableCallback(paintPick);
  // the open lightbox item → its tile (a slide's tile in the slide view)
  const openTile = openKey ? (slideView ? (gridRows.find((r) => lbKeyOfRow(r) === openKey)?.item.id ?? null) : openKey.split("#")[0]) : null;
  // the numbers: the Trending tab's from the server's view (`sum`), else from what is held
  // (DONE-GONE 2026-12-20: no To do count — the Status tabs are gone)
  const counts = useMemo(() => (sum ? { tracked: sum.tracked } : countsOf(rows, now)), [sum, rows, now]);
  const regions = useMemo(() => regionsOf([...(meta?.countries ?? []), ...(sum ? sum.countries : rows.map((r) => r.item.country))]), [sum, rows, meta]);
  const tags = useMemo(() => sum?.tags ?? topTags(rows), [sum, rows]);
  const added = useMemo(() => sum?.added ?? addedChoices(rows), [sum, rows]);
  const kindCount = (t: TrType): number | null => (sum ? (t === url.tr.type ? sum.total : sum.other) : null);
  /** the tiles the filters leave: the Trending tab's whole list (the server's count, less what a local change took out
   *  before the next answer), else what is shown (while a new view is read the count line is blank) */
  const vwSum = vw?.summary ?? null;
  const shownN = vw && vwSum && !vw.pending ? Math.max(shown.length, vwSum.shown - (vw.items ?? []).filter((it) => !shownIds.has(it.id)).length) : shown.length;
  // a carousel opens as its slides, one lightbox item each (the tile opens the first)
  const lbItems = shown
    .filter((r) => r.item.media[0]?.url)
    .flatMap((r) => (r.item.type === "carousel" && r.item.media.length > 1 ? r.item.media.map((_, i) => lbItemOf(r, tagName, i)) : [lbItemOf(r, tagName)]));
  // OP6: the Trending tab holds only what was scrolled to — the Lightbox stepping within a few items of the held end
  // reads the next tiles, so its arrows go on past them; Select mode reads every tile of the view, so Select all, the
  // set bar's « 1 hidden » and its count are exact
  const lbAt = openKey ? lbItems.findIndex((x) => x.key === openKey) : -1;
  const nearEnd = !!vw && lbAt >= 0 && lbAt >= lbItems.length - LB_AHEAD && canMore;
  const readForLb = useEffectEvent(() => loadMore());
  useEffect(() => {
    if (nearEnd) queueMicrotask(readForLb);
  }, [nearEnd]);
  const readAll = useEffectEvent(() => void vw?.loadAll());
  const selectWhole = !!vw && wantsWhole({ select: selOn, hasMore: vw.hasMore, loadingMore: vw.loadingMore, error: vw.error });
  useEffect(() => {
    if (selectWhole) queueMicrotask(readAll);
  }, [selectWhole]);
  const cards = useMemo(() => (prof.profiles ?? []).map((p) => ({ profile: p, card: profileCardOf(p, index, now) })), [prof.profiles, index, now]);
  const profRegions = useMemo(() => regionsOf((prof.profiles ?? []).map((p) => p.country)), [prof.profiles]);
  // one choice per name; the URL's id stands for every id of its choice (the same type in every market)
  const profTypes = useMemo(() => profileTypeChoices(prof.profiles), [prof.profiles]);
  const profTypeIds = typeIdsOf(profTypes, profF.accountType);
  const shownCards = cards.filter((c) => profilePasses(c.card, profF, profTypeIds));
  // the account types as the section shows them
  const typeList = at.types ?? [];
  const typeChoices = useMemo(() => modelChoicesOf(at.types ?? [], index), [at.types, index]);
  const typeChoice = modelChoiceOf(typeChoices, url.types.model);
  const typePicks = useMemo(() => typeChoicesOf(at.types ?? []), [at.types]);
  const typeBlocks = typeBlocksOf(typeList, typeF, index, prof.profiles);
  const typesMeta = typesMetaOf(typeList);
  const typeCountries = typeCountriesOf(typeList);
  // the type the URL names is opened; a type is open or closed under every market's id at once, so a block keeps its state
  // when the Country changes
  const urlTypeIds = typeIdsOf(typePicks, url.types.type);
  const openSet: ReadonlySet<string> = new Set([...openTypes, ...urlTypeIds.filter((id) => !closedUrlTypes.has(id))]);
  const toggleType = (id: string) => {
    const close = openSet.has(id);
    const ids = typeIdsOf(typePicks, id);
    const flip = (o: ReadonlySet<string>, add: boolean) => {
      const n = new Set(o);
      for (const x of ids) {
        if (add) n.add(x);
        else n.delete(x);
      }
      return n;
    };
    setOpenTypes((o) => flip(o, !close));
    if (urlTypeIds.includes(id)) setClosedUrlTypes((o) => flip(o, close));
  };

  const ambient = rows[0]?.item.media[0]?.poster_url ?? null;

  /** Download original: our copy of the reel (POST /api/trending/copy — the original, byte for byte; reused when there),
   *  then the copy is downloaded; a refusal is said in a toast, nothing opens */
  const download = useCallback(async (id: string, slide = 0) => {
    try {
      const res = await fetch("/api/trending/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, media: [slide] }) });
      const d = (await res.json().catch(() => null)) as { files?: TrendingCopiedFile[]; error?: unknown } | null;
      const f = d?.files?.[0];
      if (!res.ok || !f?.url) throw new Error(typeof d?.error === "string" ? d.error : `the copy failed (HTTP ${res.status})`);
      await downloadUrl(f.url);
    } catch (e) {
      toast({ title: "Not downloaded", detail: e instanceof Error ? e.message : String(e) });
    }
  }, []);
  const gridDownload = useStableCallback((id: string) => {
    // (a slide's tile — ST1's library posts in the Studio: that picture of its post)
    const sl = gridRows.find((r) => r.item.id === id)?.slideOf;
    void download(sl ? sl.post : id, sl?.index);
  });
  const onDownload = useCallback(
    (it: LbItem) => {
      const k = keyParts(it.key);
      return download(k.id, k.slide);
    },
    [download],
  );

  // the URL: a filter → in place; a view → pushed. The last Trending / Profiles query is kept for the way back.
  const lastQs = useRef<{ reels: string; profiles: string; content: string; types: string }>({ reels: "", profiles: "view=profiles", content: "view=content", types: "view=types" });
  useEffect(() => {
    if (view === "reels") lastQs.current.reels = qs;
    if (view === "profiles") lastQs.current.profiles = qs || "view=profiles";
    if (view === "content") lastQs.current.content = qs || "view=content";
    if (view === "types") lastQs.current.types = qs || "view=types";
  }, [view, qs]);
  const replaceQs = (n: string) => {
    setOpenKey(null);
    q.replace(n);
  };
  const pushQs = (n: string) => {
    setOpenKey(null);
    setSheet(false);
    setQDraft(null);
    setProfQDraft(null);
    endSelect();
    q.push(n);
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
    // Reels ↔ Posts keep the selection (one per library); Highlights leave the mode
    if (patch.kind && patch.kind !== libKind && patch.kind === "highlights") endSelect();
    replaceQs(libSearch(profile, { ...url.lib, character: libCharId, ...patch }));
  };
  const setProf = (patch: Partial<ProfFilters>) => replaceQs(profSearch({ ...profF, ...patch }));
  const setProfQ = (s: string) => {
    setProfQDraft(s);
    q.replace(profSearch({ ...profF, q: s }));
  };
  const setContent = (patch: Partial<ContentFilters>) => {
    if ("character" in patch) keepChar(patch.character ?? null);
    replaceQs(contentSearch({ ...url.content, ...patch }));
  };
  // the switch (Profiles ∣ All content): a view each (pushed — Back returns), the tab's network + Region carried over, the
  // side kept for the tab's next opening
  const switchFollowed = (m: FollowedMode) => {
    setPref("followed", m, [FOLLOWED_MODE_KEY, m]);
    const last = readTrUrl(new URLSearchParams(m === "content" ? lastQs.current.content : lastQs.current.profiles), prefs.lastChar);
    pushQs(m === "content" ? toContentSearch(last.content, url.prof) : toProfilesSearch(last.prof, url.content));
  };
  const setTypes = (patch: Partial<TypeFilters>) => replaceQs(typesSearch({ ...typeF, ...patch }));
  const setTypesQ = (s: string) => {
    setQDraft(s);
    q.replace(typesSearch({ ...typeF, q: s }));
  };
  const setView = (v: string) => {
    if (v === "profiles" && view !== "profiles" && !isContent) pushQs(prefs.followed === "content" ? lastQs.current.content : lastQs.current.profiles);
    else if (v === "types" && view !== "types") pushQs(lastQs.current.types);
    else if (v === "reels" && view !== "reels") pushQs(lastQs.current.reels);
  };
  const openLibrary = (p: TrendingProfile) => {
    const twice = (prof.profiles ?? []).filter((x) => x.handle === p.handle).length > 1;
    const c = characterOfProfile(p, index);
    setLibFrom("profiles");
    pushQs(libSearch({ handle: p.handle, ...(twice ? { network: p.network } : {}) }, { kind: "reels", status: "all", character: c?.id ?? url.prof.character ?? prefs.lastChar }));
  };
  // US1: Enter in Profiles' search opens the first card it leaves (as the Search palette's ↵ opens its first row)
  const openFirstCard = () => {
    const first = profQ.trim() ? shownCards[0] : undefined;
    if (first) openLibrary(first.profile);
  };
  // an account of a type → the existing library (never a not_followed one — its card is not a button)
  const openAccount = (a: AccountCard) => {
    if (!a.open) return;
    const followed = (prof.profiles ?? []).filter((x) => x.handle.toLowerCase() === a.handle.toLowerCase());
    const p = followed.find((x) => x.network === a.network) ?? null;
    const c = p ? characterOfProfile(p, index) : null;
    setLibFrom("types");
    pushQs(libSearch({ handle: p?.handle ?? a.handle, ...(followed.length > 1 || (!p && a.network !== "instagram") ? { network: a.network } : {}) }, { kind: "reels", status: "all", character: c?.id ?? prefs.lastChar }));
  };
  // an opened account type's « All content » → that type's All content (the CRM feed's `type`: every market, or the chosen one)
  const openTypeContent = (b: TypeBlock) => {
    setContentFrom("types");
    pushQs(contentSearch({ network: null, country: b.country || null, kind: "reels", status: "all", character: url.content.character, accountType: b.id }));
  };
  // a profile's tag → the Account types scope, that type alone (opened), its market's accounts — Country = All then shows
  // every market's
  const openType = (id: string) => {
    setClosedUrlTypes(new Set());
    pushQs(typesSearch({ country: typeCountryOf(id, at.types, prof.profiles), model: null, q: "", type: id }));
  };
  // the Account types row's Account type ▾ → that type, opened
  const pickType = (id: string | null) => {
    setClosedUrlTypes(new Set());
    setTypes({ type: id });
  };
  // a card's chip → its library (KS1: All content's place comes back with its query, below)
  function openFromContent(chip: ContentChip) {
    setLibFrom("content");
    pushQs(libraryFromContent(chip, url.content));
  }
  const toProfiles = () => pushQs(libFrom === "types" ? lastQs.current.types : libFrom === "content" ? lastQs.current.content : lastQs.current.profiles);

  // the floating control — desktop shape · | · − · + · | · sound; the phone Filter (+ its badge) · | · sound (a
  // library: the sound alone — its Filter is the pushed strip's)
  const badge = filterBadge(view, { ...url, lib: { ...url.lib, character: libCharId }, prof: profF, types: typeF, content: url.content });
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
  const viewTools = (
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
    </ViewToolsView>
  );
  // a library on the phone is a pushed screen: back · @handle · "48 reels · 12 posts" · the Filter
  const reelN = shownProfile?.reel_count ?? null;
  const postN = shownProfile?.post_count ?? null;
  const libStats = reelN !== null && postN !== null ? TR_COPY.libStats(reelN, postN) : undefined;
  // an account type's All content opened from its block: the crumb (desktop) / a pushed screen (phone) names the type
  const typeContent =
    isContent && contentFrom === "types" && url.content.accountType
      ? { id: url.content.accountType, name: typeChoiceOf(profTypes, url.content.accountType)?.name ?? typeList.find((t) => t.id === url.content.accountType)?.name ?? TR_COPY.accountType }
      : null;
  const pushed = useMemo<PushedStripProps | null>(
    () =>
      phone && view === "library" && profile
        ? { title: `@${profile.handle}`, back: libFrom === "types" ? "/trending?view=types" : libFrom === "content" ? "/trending?view=content" : "/trending?view=profiles", ...(libStats ? { meta: libStats } : {}), actions: filterBtn }
        : phone && typeContent
          ? { title: typeContent.name, back: "/trending?view=types", meta: TR_COPY.allContent, actions: filterBtn }
          : null,
    // filterBtn is rebuilt every render; what it shows is the badge and the sheet state
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phone, view, profile?.handle, libStats, badge, sheet, libFrom, typeContent?.id, typeContent?.name],
  );

  // the open tile scrolls into view as the lightbox steps
  const scroller = useRef<HTMLDivElement | null>(null);
  // KS1: each view's query keeps its place — back to Profiles / All content / Account types from a library (its Back, the
  // browser's), a view tab gone back to, lands where it was left. In the Studio the source pane keeps it (CSW7)
  const placeRef = useScrollPlace(embed ? null : `trending:${qs}`);
  const scrollerRef = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      placeRef(el);
    },
    [placeRef],
  );
  useEffect(() => {
    if (!openTile) return;
    scroller.current?.querySelector(`.tr-tile[data-id="${CSS.escape(openTile)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [openTile]);

  // ── the controls ──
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
      : isContent
        ? content.items
          ? shown.length.toLocaleString("en-US")
          : ""
      : view === "types"
        ? at.types
          ? TR_COPY.typesCount(typeBlocks.length)
          : ""
      : view === "library"
        ? libKind === "highlights"
          ? hlStories.toLocaleString("en-US")
          : feed.items && !libView.pending
            ? shownN.toLocaleString("en-US")
            : ""
        : feed.items && !trView.pending
          ? TR_COPY.count(shownN, url.tr.type)
          : "";

  // the switch's count: the profiles the tab shows (All content: those of its network + Region — the ones it lists)
  const contentTypeIds = typeIdsOf(profTypes, url.content.accountType);
  const followedN = isContent ? cards.filter((c) => profilePasses(c.card, { network: url.content.network, country: url.content.country, character: null, accountType: url.content.accountType ?? null }, contentTypeIds)).length : shownCards.length;
  const followedSwitch = (ph: boolean) => <FollowedSwitch mode={isContent ? "content" : "profiles"} n={prof.profiles ? followedN : null} onPick={switchFollowed} phone={ph} />;
  const contentProps = { f: url.content, regions: profRegions, chars, types: profTypes, total: content.items ? content.total : null, onChange: setContent };
  const row2 = isContent ? (
    <>
      {followedSwitch(false)}
      <ContentBar {...contentProps} count={countText} />
    </>
  ) : view === "profiles" ? (
      <>
        {followedSwitch(false)}
        <Seg label={TR_COPY.network} opts={networkOpts(NETWORK_ORDER)} value={url.prof.network ?? "all"} onPick={(k) => setProf({ network: k === "all" ? null : (k as Platform) })} />
        {profRegions.length > 0 && <Seg label={TR_COPY.region} opts={regionOpts(profRegions)} value={url.prof.country ?? "all"} onPick={(k) => setProf({ country: k === "all" ? null : k })} />}
        <CharacterDrop chars={chars} value={url.prof.character} onPick={(id) => setProf({ character: id })} />
        {(profTypes.length > 0 || url.prof.accountType) && <TypeDrop types={profTypes} value={url.prof.accountType ?? null} onPick={(id) => setProf({ accountType: id })} />}
        <TypeSearch value={profQ} onChange={setProfQ} onEnter={openFirstCard} />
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
        {url.types.type && <TypeDrop types={typePicks} value={url.types.type} onPick={pickType} />}
        <TypeSearch value={typesQ} onChange={setTypesQ} />
        <span className="sp" />
        <Count text={countText} />
      </>
    ) : view === "library" ? (
      <>
        <Seg label={TR_COPY.library} opts={libOpts} value={libKind} onPick={(k) => setLib({ kind: k as LibKind })} />
        {libKind === "highlights" && <span className="hint">{TR_COPY.highlightsHint}</span>}
        <CharacterDrop chars={chars} value={libCharId} onPick={(id) => setLib({ character: id })} />
        {libKind !== "highlights" && <SortDrop value={url.lib.sort ?? DEFAULT_SORT} lib onPick={(k) => setLib({ sort: k })} />}
        <span className="sp" />
        <Count text={countText} />
      </>
    ) : (
      <>
        <Seg label={TR_COPY.type} opts={typeOpts} value={url.tr.type} onPick={(k) => setTr({ type: k as TrType })} />
        {regions.length > 0 && <Seg label={TR_COPY.region} opts={regionOpts(regions)} value={url.tr.country ?? "all"} onPick={(k) => setTr({ country: k === "all" ? null : k })} />}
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
        <SortDrop value={trSortOf(url.tr)} onPick={(k) => setTr({ sort: k })} />
        <span className="sp" />
        <Count text={countText} />
      </>
    );
  // the set's items for Download (a post: every file) and the tools (a library adds Recreate)
  const dlItems = bar.rows.map((r) => (r.slideOf ? { id: r.slideOf.post, post: true, files: 1, slide: r.slideOf.index } : { id: r.item.id, post: r.item.type === "carousel", files: r.item.media.length }));
  // CP1: Compare — the set's pictures and reels side by side in the Lightbox (a whole post = every slide)
  const [comparing, setComparing] = useState(false);
  if (comparing && !selOn) setComparing(false);
  // (nothing built with nothing picked: it mapped every held row on every render)
  const compareItems = bar.rows.length ? compareItemsOf(bar.rows, rows, tagName) : NO_LB_ITEMS;
  const compareTool = { n: compareItems.length, onClick: () => setComparing(true) };
  const toolsOf = (ph: boolean) => (
    <ToolsTrending
      phone={ph}
      n={bar.rows.length}
      ids={setIdsText(bar.rows)}
      onSave={(a) => {
        setSaveNote(false);
        setSetSave(a);
      }}
      onNote={(a) => {
        setSaveNote(true);
        setSetSave(a);
      }}
      onDownload={() => void tdl.download(dlItems)}
      busy={tdl.busy}
      compare={compareTool}
      {...(libSel ? { recreate: { posts: rset.posts.length, onClick: openRecreate } } : {})}
    />
  );
  // ST1: the Studio's right side — each tile's media wrapped by the host (its drag into the bar, +): a slide's tile
  // carries its post (the whole item) and its index, a reel itself; the lightbox's slide on show the same; Select mode
  // puts the selected tiles into the bar, in the grid's order
  const gridById = useMemo(() => new Map(gridRows.map((r) => [r.item.id, r] as const)), [gridRows]);
  // OG1: every tile's media carries its use badge (how many finished outputs the click shows; none = no badge) — a click
  // opens the original and what was made from it. A whole post's tile counts any of its pictures.
  // (a render function — called while a tile renders — so a real useCallback: a tile that renders gets this pass's
  // function. Its identity changes with what it draws, but the tiles skip that change (sameTile): each row's `og`
  // signature already says when ITS badge, Done by or Select changed, so only those tiles redraw)
  const embedWrap = embed?.wrap;
  const openOg = ogBox.open;
  const wrapMedia = useCallback((id: string, media: ReactNode) => {
    const r = gridById.get(id);
    const o = r ? ogOf(r) : null;
    if (!o) return media;
    const { p, n, runs, hers } = o;
    return (
      <div className="og-wrap">
        {embedWrap ? embedWrap(p.item, p.slide, media, wrapSelect) : media}
        {her && <DoneTag name={her.name} runs={hers} onOpen={() => openOg({ item: p.item, n, runs: hers })} />}
        <UsesBadge runs={runs} onOpen={() => openOg({ item: p.item, n, runs })} />
      </div>
    );
  }, [gridById, ogOf, embedWrap, wrapSelect, her, openOg]);
  const lbActions = embed?.lbAction
    ? (it: LbItem) => {
        const k = keyParts(it.key);
        const item = postOf.get(k.id);
        return item ? embed.lbAction?.(item, k.slide) : null;
      }
    : undefined;
  // the picked tiles in the grid's order, then the picked ones the grid does not show now
  const pickedPictures = () => {
    const inGrid = gridRows.filter((r) => selected.has(r.item.id));
    const hidden = [...(picks?.values() ?? [])].filter((r) => !gridById.has(r.item.id));
    return [...inGrid, ...hidden].map(pictureOf).filter((p) => p !== null);
  };
  const putAll = embed?.putAll;
  const putBtn = putAll && selOn && !phone && (
    <button
      type="button"
      className="tr-quiet sth-putall"
      onClick={() => {
        putAll(pickedPictures());
        endSelect();
      }}
    >
      {ST_PUT(bar.rows.length)}
    </button>
  );
  // CX1: the right-click menu's Copy / Put in the bar — a post's slide as the Studio's Trending brings it over, and Select
  // mode's picks (the page and the Studio's Trending alike)
  const lbContent: LbContent = {
    barOf: (it) => {
      const { id, slide } = keyParts(it.key);
      const post = postOf.get(id);
      return post ? barOfItem(post, slide) : null;
    },
    picked: () =>
      selOn
        ? pickedPictures().flatMap((p) => {
            const bar = barOfItem(p.item, p.slide);
            return bar ? [{ bar, still: stillOf(p.item, p.slide), label: p.item.author_handle }] : [];
          })
        : null,
  };
  const setBar = selOn && !phone && (
    <ActionSetBar
      n={bar.rows.length}
      hidden={bar.hidden}
      allN={bar.allN}
      title={countWordsOf(shape)}
      onSelectAll={selectAll}
      onClear={clearSel}
      tools={toolsOf(false)}
      canDo={reelIds.length > 0}
      onDo={openSwap}
      onDone={endSelect}
      doLabel={SWAP_DO.label}
      doTip={SWAP_DO.tip}
    />
  );
  // the Studio: Put N in the bar beside the set bar, one group (it wraps under the row's left part in the narrow pane)
  const acts = putBtn ? (
    <div className="sth-sel">
      {putBtn}
      {setBar}
    </div>
  ) : (
    setBar
  );

  const addBtn = view === "reels" && !selOn && (
    <button type="button" className="tr-addbtn" title={ADD_COPY.buttonTip} onClick={() => setAddOpen(true)}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <path d="M12 5v14M5 12h14" />
      </svg>
      {ADD_COPY.button}
    </button>
  );

  const row1 =
    view === "library" && profile ? (
      <>
        <nav className="tr-crumb" aria-label={TR_COPY.breadcrumb}>
          <button type="button" className="back" onClick={toProfiles}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
            {libFrom === "types" ? TR_COPY.accountTypes : libFrom === "content" ? TR_COPY.allContent : TR_COPY.crumbBack}
          </button>
          <span className="sl">/</span>
          {shownProfile?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="av" src={thumbUrl(shownProfile.avatar_url, 200)} onError={thumbFallback} alt="" />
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
        {acts}
      </>
    ) : typeContent ? (
      <>
        <nav className="tr-crumb" aria-label={TR_COPY.breadcrumb}>
          <button type="button" className="back" onClick={() => pushQs(lastQs.current.types)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
            {TR_COPY.accountTypes}
          </button>
          <span className="sl">/</span>
          <span className="h">{typeContent.name}</span>
          <span className="st">· {TR_COPY.allContent}</span>
        </nav>
        {acts}
      </>
    ) : (
      <>
        <div className="tr-seg" role="group" aria-label={TR_COPY.viewsAll}>
          {[
            { key: "reels", label: TR_COPY.trending },
            { key: "profiles", label: TR_COPY.profiles },
            { key: "types", label: TR_COPY.accountTypes },
          ].map((s) => (
            <button key={s.key} type="button" className={view === s.key || (isContent && s.key === "profiles") ? "on" : undefined} aria-pressed={view === s.key || (isContent && s.key === "profiles")} onClick={() => setView(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
        <span className="tr-meta">
          {view === "profiles" || isContent
            ? prof.profiles
              ? TR_COPY.profilesMeta(prof.profiles.length)
              : ""
            : view === "types"
              ? at.types
                ? TR_COPY.typesMeta(typesMeta.types, typesMeta.accounts)
                : ""
              : feed.items
                ? TR_COPY.meta(counts.tracked)
                : ""}
        </span>
        {addBtn}
        {acts}
      </>
    );

  // the phone's second bar + summary line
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
          value={isContent ? "profiles" : view}
          onChange={setView}
          label={TR_COPY.viewsAll}
          size={32}
        />
        <span className="sp" />
        {addBtn}
      </>
    );
  const summary = isContent
    ? content.items
      ? TR_COPY.libSummary(contentChar?.name ?? null, shown.length)
      : ""
    : view === "profiles"
      ? prof.profiles
        ? TR_COPY.profilesMeta(prof.profiles.length)
        : ""
      : view === "types"
        ? at.types
          ? TR_COPY.typesMeta(typesMeta.types, typesMeta.accounts)
          : ""
      : view === "library"
        ? TR_COPY.libSummary(libChar?.name ?? null, libKind === "highlights" ? hlStories : shownN)
        : feed.items
          ? TR_COPY.summary(trChar?.name ?? null, shownN, url.tr.type)
          : "";

  const sheetBody: ReactNode = isContent ? (
    <ContentSheet {...contentProps} />
  ) : view === "profiles" ? (
      <>
        <SheetGroup label={TR_COPY.search}>
          <TypeSearch phone value={profQ} onChange={setProfQ} onEnter={openFirstCard} />
        </SheetGroup>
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
              opts={[{ key: "", label: TR_COPY.all }, ...typeChipOpts(profTypes)]}
              on={(k) => typeKeyOf(profTypes, url.prof.accountType) === k}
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
              opts={[{ key: "", label: TR_COPY.all }, ...typeChipOpts(typePicks.filter((t) => t.ids.includes(url.types.type ?? "")))]}
              on={(k) => typeKeyOf(typePicks, url.types.type) === k}
              onPick={(k) => pickType(k || null)}
            />
          </SheetGroup>
        )}
      </>
    ) : view === "library" ? (
      <>
        <SheetGroup label={TR_COPY.character}>
          <CharacterChips chars={chars} value={libCharId} onPick={(id) => setLib({ character: id })} short={shortName} />
        </SheetGroup>
        {libKind !== "highlights" && (
          <SheetGroup label={TR_COPY.sort}>
            <SortChips value={url.lib.sort ?? DEFAULT_SORT} lib onPick={(k) => setLib({ sort: k })} />
          </SheetGroup>
        )}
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
        <SheetGroup label={TR_COPY.sort}>
          <SortChips value={trSortOf(url.tr)} onPick={(k) => setTr({ sort: k })} />
        </SheetGroup>
      </>
    );

  // the tiles' Sort (which number the mix tile leads with): All content's Oldest reads as Newest
  const tileSort = isContent ? tileSortOf(contentSortOf(url.content.kind, url.content.sort)) : view === "library" ? url.lib.sort : url.tr.sort;
  const tileClock = useMemo(() => ({ sort: tileSort, now }), [tileSort, now]);
  const cols = embed ? TR_COLS[TR_COLS_DEFAULT] : (TR_COLS[prefs.zoom] ?? TR_COLS[TR_COLS_DEFAULT]);
  // the one reading effect: feedReadOf's read-on (a library, All content), and OP6's backstop — the Trending tab reads
  // on by scrolling only, so when what it holds does not fill the scroller (a tall screen with many columns, a re-filter
  // that left few held tiles) no scroll can come and it reads on by itself until it does (a failed read stops it:
  // canMore tests the error). The two never both hold: read.auto is never true on the Trending tab (its cap is 0)
  const fillOn = !!vw && !embed && canMore;
  useEffect(() => {
    if (!active) return;
    if (read.auto || (fillOn && scroller.current && shortOfScreen(scroller.current))) queueMicrotask(readOn);
  }, [read.auto, loaded, active, fillOn, shown.length, cols]);
  const body =
    isContent && content.unavailable ? (
      <Empty text={TR_COPY.contentUnavailable} />
    ) : view === "profiles" ? (
      prof.error && !prof.profiles ? (
        <Empty text={prof.error} onReload={prof.reload} />
      ) : prof.profiles && cards.length > 0 && shownCards.length === 0 ? (
        <Empty text={TR_COPY.nothingMatches} />
      ) : (
        <ProfileCards cards={shownCards} onOpen={openLibrary} onType={openType} />
      )
    ) : view === "types" ? (
      at.error && !at.types ? (
        <Empty text={at.error} onReload={at.reload} />
      ) : !at.types ? null : at.types.length === 0 ? (
        <Empty text={TR_COPY.noTypes} />
      ) : typeBlocks.length === 0 ? (
        <Empty text={TR_COPY.nothingMatches} />
      ) : (
        <AccountTypeList blocks={typeBlocks} open={openSet} onToggle={toggleType} onOpen={openAccount} onContent={openTypeContent} />
      )
    ) : view === "library" && libKind === "highlights" && profile ? (
      <div className="tr-hl">
        <TrendingHighlights handle={profile.handle} {...(net ? { network: net } : {})} tiktok={tiktok} state={hl} now={now} cols={cols} phone={phone} />
      </div>
    ) : feed.error && !feed.items ? (
      <Empty text={feed.error} onReload={feed.reload} />
    ) : feed.items && shown.length === 0 && !canMore && !read.note && !vw?.pending ? (
      <Empty text={isContent && feed.total === 0 ? TR_COPY.contentNothing(url.content.kind) : TR_COPY.nothing} />
    ) : (
      <TrendingReels
        rows={tiles}
        cols={cols}
        shape={phone || embed ? "rows" : prefs.shape}
        phone={phone}
        openKey={openTile}
        library={view === "library" || isContent}
        select={selOn}
        selected={selected}
        onOpen={gridOpen}
        onToggle={gridToggle}
        onHold={selKey ? gridHold : undefined}
        onPaint={selKey && (!embed || selOn) ? gridPaint : undefined}
        onDownload={gridDownload}
        wrapMedia={wrapMedia}
        onUnsave={gridUnsave}
        ofm={url.ofm ? tileClock : null}
        // MX1b (2026-12-05, validated by Adam): the mix tile is the default; `?tile=ofm` stays a preview, `?tile=mix` a
        // no-op alias. ST2 (2026-12-12 — Adam: the Studio's Trending still showed the old card): the Studio's right side
        // draws the same mix tile (↗ badge, stacked numbers; OG2's Done by and the phone's + kept clear — ./hub.css)
        mix={url.ofm ? null : tileClock}
      />
    );

  return (
    <div className="tr-root" data-view={view} data-select={selOn ? "on" : undefined}>
      {/* TT1: the badges' hover tier (the Studio's own HoverTips covers an embedded hub) */}
      {!phone && !embed && <HoverTips />}
      {!embed && <HubShell tools={viewTools} pushed={pushed} hideTabBar={phone && selOn} ambient={ambient} />}
      {phone ? (
        <>
          {/* ST1: in the Studio a library's crumb stays (no pushed screen there), and the Filter sits in the bar */}
          {embed && view === "library" && <div className="tr-h1">{row1}</div>}
          <div className={`tr-sub${view === "library" ? " lib" : ""}`}>
            {subBar}
            {embed && view !== "types" && filterBtn}
          </div>
        </>
      ) : (
        <div className="tr-heads">
          <div className={`tr-h1${sheetOn ? " sheet" : ""}`}>{row1}</div>
          <div className="tr-h2">{row2}</div>
        </div>
      )}
      <div className={`tr-scroll${vw?.pending ? " pending" : ""}`} ref={scrollerRef} onScroll={onScroll} aria-busy={vw?.pending ? true : undefined}>
        {phone && !selOn && (view === "profiles" || isContent) && <div className="tr-fswrow">{followedSwitch(true)}</div>}
        {phone && selOn ? <PhoneSelSummary bar={bar} onSelectAll={selectAll} onDone={endSelect} /> : phone && summary && <div className="tr-count">{summary}</div>}
        {body}
        {/* a thin All content grid says where its reading stands (never "Nothing here" over a list still being read) */}
        {read.note === "reading" && <Empty text={TR_COPY.searching(loaded, feed.total)} />}
        {read.note === "stopped" && <Empty text={TR_COPY.searchedSoFar(loaded, feed.total)} onReload={searchFurther} action={TR_COPY.searchFurther} />}
        {embed && moreAtEnd && <MoreWhenSeen onMore={loadMore} />}
      </div>
      {phone && sheet && (
        <FilterSheetFrame count={countText} onClose={() => setSheet(false)}>
          {sheetBody}
        </FilterSheetFrame>
      )}
      {phone && selOn && <PhoneActionBar tools={toolsOf(true)} canDo={reelIds.length > 0} onDo={openSwap} doLabel={SWAP_DO.label} doTip={SWAP_DO.tip} />}
      {selOn && setSave !== undefined && bar.rows.length > 0 && (
        <SavePicker
          mode={{ kind: "save", ids: bar.rows.map((r) => r.item.id), characterId: saveCharacterOf(bar.rows.map((r) => r.character?.id ?? null), char?.id ?? null) }}
          anchor={setSave}
          noteFirst={saveNote}
          phone={phone}
          onClose={() => setSetSave(undefined)}
          onDone={(d) => {
            setSetSave(undefined);
            markSaved(bar.rows.map((r) => r.item.id), d.saved !== undefined && d.saved >= bar.rows.length);
            toast({ kind: "ok", title: SAVED_COPY.savedTo(d.folder.path), action: { label: SAVED_COPY.open, run: () => router.push(savedHref(d.folder.id)) } });
          }}
        />
      )}
      {sheetOn && recreateOpen && <RecreateSheet posts={rset.posts} skipped={rset.reels} phone={phone} characterHint={char?.id ?? null} onClose={() => setRecreateOpen(false)} onRan={onRecreated} />}
      {ogBox.node}
      <Lightbox items={lbItems} openKey={selOn ? null : openKey} onOpen={setOpenKey} variant="trending" onDownload={onDownload} characterHint={char?.id ?? null} saved={lbSaved} actions={lbActions} content={lbContent} back={embed ? null : "trending"} />
      {comparing && compareItems.length > 0 && (
        <CompareLightbox items={compareItems} onClose={() => setComparing(false)} variant="trending" onDownload={onDownload} characterHint={char?.id ?? null} saved={lbSaved} actions={lbActions} />
      )}
      {addOpen && <AddTrendsDialog onClose={() => setAddOpen(false)} />}
    </div>
  );
}

/** the page's shell, on /trending only (ST1: the Studio has its own): the floating control, the phone's pushed screen
 *  for a library, the tab bar hidden while Select's action bar is up, the ambient still */
function HubShell({ tools, pushed, hideTabBar, ambient }: { tools: ReactNode; pushed: PushedStripProps | null; hideTabBar: boolean; ambient: string | null }) {
  useViewTools(tools);
  usePushedStrip(pushed);
  useHideTabBar(hideTabBar);
  useAmbient(ambient);
  return null;
}

/** CP1: the set's pictures and reels for Compare (a whole post = every slide; a slide picked alone = that slide) */
function compareItemsOf(picked: readonly ReelRow[], rows: readonly ReelRow[], tagName: (slug: string) => string): LbItem[] {
  const rowOfPost = new Map(rows.map((r) => [r.item.id, r] as const));
  return picked
    .flatMap((r) => {
      const post = r.slideOf ? rowOfPost.get(r.slideOf.post) : null;
      if (r.slideOf) return [post ? lbItemOf(post, tagName, r.slideOf.index) : lbItemOf(r, tagName)];
      return r.item.type === "carousel" && r.item.media.length > 1 ? r.item.media.map((_, i) => lbItemOf(r, tagName, i)) : [lbItemOf(r, tagName)];
    })
    .filter((x) => x.url);
}
const NO_LB_ITEMS: LbItem[] = [];
/** how far below the view the next page is asked for (RG1: further than loadAhead asks for pictures) */
const MORE_AHEAD = 1600;

/** ST1: in the Studio the pane scrolls, not the Hub's own scroller — more is read as the grid's end comes near */
function MoreWhenSeen({ onMore }: { onMore: () => void }) {
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!end.current) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && onMore(), { rootMargin: `${MORE_AHEAD}px` });
    io.observe(end.current);
    return () => io.disconnect();
  }, [onMore]);
  return <div ref={end} className="tr-more" aria-hidden />;
}

/** Country: All · the codes (the Region control's look, "All countries") */
const countryOpts = (codes: readonly string[]): SegOpt[] => [{ key: "all", label: TR_COPY.all, aria: TR_COPY.allCountries }, ...codes.map((c) => ({ key: c, label: c, flag: regionFlag(c), aria: c }))];

function Empty({ text, onReload, action = TR_COPY.reload }: { text: string; onReload?: () => void; action?: string }) {
  return (
    <div className="tr-empty">
      <span>{text}</span>
      {onReload && (
        <button type="button" onClick={onReload}>
          {action}
        </button>
      )}
    </div>
  );
}
