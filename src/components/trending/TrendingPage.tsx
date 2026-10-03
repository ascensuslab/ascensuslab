"use client";

// Trending (2026-09-30, Daniel: "build the trending page, make sure the design matches what we have";
// opus5-changes/2026-09-30-trending/PLAN.md) — the agency's feed of reels and carousels, as a Stone
// page like History: header "Trending · reels and carousels from the agency feed" + a quiet "updated
// 2 min ago · ↻"; the bar — pills All · Reels · Carousels, the Todo · Done · All seg (default Todo),
// the filter chips (TrendingFilters), the search (client-side); the day-grouped grid (TrendingGrid);
// the floating side panel (TrendingRail; the phone's bottom sheet while something is selected).
// Type, status and the chips live in the URL (?type=reel&status=done&country=US) so a reload keeps
// them; the search does not. Data: useTrending (the query, Load more, the live merge, the marks).
// Until the agency's API is set (TRENDING_API_URL) the feed is the mock built from your own storage —
// the header says "mock feed". trending.css is this page's (stone.css is shared and locked; the
// Board's motionboard.css is the precedent).
// Multi-select (2026-09-30): useRangeSelect over the visible tiles (after the search, in grid order) — the
// tile's check, ⌘-click, ⇧-range, ⌘A all, esc none — and TrendingSelbar at the grid's foot. A filter change
// clears it; what a Send leaves selected comes back from Bulk (takePicked). Desktop only: no pick, no bar
// at phone width.
// Profiles (2026-09-30, Daniel: mirror the agency's two tabs): the pills are now the SCOPE — Trending ·
// Profiles, like History's (?scope=profiles); the type moved into a seg beside the status seg; the chips, the
// status and the search stay on Trending. Profiles = the followed profiles' cards (TrendingProfiles); a card
// opens its library (?scope=profiles&profile=handle[&network=…], pushed so Back returns to the cards): the
// crumb "Profiles › @handle · 315 reels", then the SAME grid, panel, multi-select and Sends over that
// profile's reels (useTrending's profile source — no poll, no status filter). Leaving Trending keeps its
// query for the way back (sessionStorage TRENDING_QS_KEY).
// Done by (2026-09-30, Adam's UI): the Model chip is the primary control ("All models" when unset,
// `model=X` in the URL). With X, the list is X's assignments split by X's done-by (useTrending) — Todo = not
// done for X — and a page that splits to nothing loads the next by itself; the panel / foot / bar mark
// "Done for X". With All models, Todo / Done is the agency's status; items done for some models stay in Todo,
// un-dimmed, with their done-by pill.
// Profile posts (2026-10-02, Adam: a followed profile's photos and carousels, never mixed with its reels): the
// crumb reads "Profiles › @handle · 257 reels · 225 posts" (the posts left out at 0); under it, Adam's order,
// the library seg "Reels 257 | Posts 225" with its hint ("Videos only." / "Photos and carousels."), then the
// grid. The library is in the URL (&kind=posts; reels is the default and stays out; anything else = reels);
// switching it is a new list (selection and panel clear). Posts are carousels: the same tiles, panel,
// multi-select, marks and Sends as Trending's carousels. A library groups by MONTH (a back catalogue has one item a
// day — Fable); Trending keeps its day groups. Status (Daniel, 2026-10-02): the library row ends with Trending's
// Todo · Done · All seg (StatusSeg — one component for both), default Todo, `&status=done|all` in the URL like
// Trending's; the split is useTrending's (client-side — the agency ignores status on these routes), All-models
// semantics (no model picker here). Switching it keeps the library; switching the library keeps it.
// Highlights (2026-10-03, Adam: "a Highlights tab in the profile view, next to Reels and Posts"): the seg's third item
// "Highlights 3" (`&kind=highlights`; the count = the answer's total once it landed — asked as soon as a profile opens,
// Adam's rule, so the count shows from any tab). Its body is TrendingHighlights (blocks per highlight, the 9:16 grid,
// per-file download, Download all, MediaLightbox) — no status seg, no multi-select, no panel item there (the panel
// says how it works). A TikTok profile (its network from the URL, else from the profiles list — nothing is asked
// before that is known) has the item disabled, "Instagram only", and never asks.

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ToastHost } from "@/components/ui/feedback";
import { HANDLE_RE, NETWORK_RE, querySearch, readQuery } from "@/lib/trending/shape";
import { matchesSearch, relTime } from "@/lib/trending/format";
import { useRangeSelect } from "@/lib/useRangeSelect";
import { useIsPhone } from "@/lib/useIsPhone";
import type { TrendingItem, TrendingProfile, TrendingProfileTab, TrendingStatusFilter, TrendingType } from "@/lib/trending/types";
import { useTrending, useTrendingMeta, type FeedSource, type TrendingFilters } from "@/components/trending/useTrending";
import { ProfileCards, useProfiles } from "@/components/trending/TrendingProfiles";
import { TrendingHighlights, useHighlights } from "@/components/trending/TrendingHighlights";
import { TrendingGrid } from "@/components/trending/TrendingGrid";
import { TrendingFilterChips } from "@/components/trending/TrendingFilters";
import TrendingRail from "@/components/trending/TrendingRail";
import TrendingSelbar, { takePicked } from "@/components/trending/TrendingSelbar";
import { SearchGlyph, AscensusGlyph } from "@/components/trending/icons";
import { useNow } from "@/components/trending/useNow";
import "@/components/trending/trending.css";

const TYPES: { value: TrendingType | undefined; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "reel", label: "Reels" },
  { value: "carousel", label: "Carousels" },
];
const STATUSES: { value: TrendingStatusFilter; label: string }[] = [
  { value: "todo", label: "Todo" },
  { value: "done", label: "Done" },
  { value: "all", label: "All" },
];
const SCOPES = [
  { value: "trending", label: "Trending" },
  { value: "profiles", label: "Profiles" },
] as const;
type Scope = (typeof SCOPES)[number]["value"];
/** a profile's tabs: its two libraries (Adam's seg and hints, 2026-10-02) and its highlights (2026-10-03) */
const LIBRARIES: { value: TrendingProfileTab; label: string; hint: string; one: string; many: string }[] = [
  { value: "reels", label: "Reels", hint: "Videos only.", one: "reel", many: "reels" },
  { value: "posts", label: "Posts", hint: "Photos and carousels.", one: "post", many: "posts" },
  { value: "highlights", label: "Highlights", hint: "Stories kept on the profile, in story order.", one: "highlight", many: "highlights" },
];

/** the Todo · Done · All seg — Trending's bar and a profile library's row share it (same look, same keys) */
function StatusSeg({ value, onChange }: { value: TrendingStatusFilter; onChange: (s: TrendingStatusFilter) => void }) {
  return (
    <span className="st-seg" role="group" aria-label="Status" data-seg="status">
      {STATUSES.map((s) => (
        <button key={s.value} type="button" className={value === s.value ? "on" : ""} aria-pressed={value === s.value} onClick={() => onChange(s.value)}>
          {s.label}
        </button>
      ))}
    </span>
  );
}

/** the Trending query kept while the Profiles scope is open */
const TRENDING_QS_KEY = "rs.trending.qs";

/** the URL's filters (status "todo" is the default and stays out of the URL) */
function filtersOf(search: string): TrendingFilters {
  const { type, status, country, network, tag, model, added_by } = readQuery(new URLSearchParams(search));
  return { type, status: status === "todo" ? undefined : status, country, network, tag, model, added_by };
}

type View = {
  scope: Scope;
  filters: TrendingFilters;
  profile: { handle: string; network?: string } | null;
  /** a profile's tab (?kind=posts | highlights; reels by default — an unknown kind too) */
  library: TrendingProfileTab;
  /** Profiles scope (Daniel 2026-09-30): the market the cards are filtered to — a country code from the
   *  profiles themselves (US, FR, whatever the agency follows next), "" = every market */
  market: string;
};

/** what the URL shows: the Trending query, the Profiles cards, or one profile's library */
function viewOf(search: string): View {
  const sp = new URLSearchParams(search);
  if (sp.get("scope") !== "profiles") return { scope: "trending", filters: filtersOf(search), profile: null, library: "reels", market: "" };
  const handle = (sp.get("profile") ?? "").trim().replace(/^@/, "");
  const network = (sp.get("network") ?? "").toLowerCase();
  const market = (sp.get("country") ?? "").trim().toUpperCase();
  const status = sp.get("status");
  return {
    scope: "profiles",
    // a library's status seg (todo = the default, out of the URL — Trending's rule)
    filters: status === "done" || status === "all" ? { status } : {},
    profile: HANDLE_RE.test(handle) ? { handle, ...(NETWORK_RE.test(network) ? { network } : {}) } : null,
    library: sp.get("kind") === "posts" ? "posts" : sp.get("kind") === "highlights" ? "highlights" : "reels",
    market: /^[A-Z]{2}$/.test(market) ? market : "",
  };
}

const PROFILES_NONE = {
  title: "Profiles",
  text: "The accounts the agency follows. Click one for its reels, posts and highlights — the same grid, panel, multi-select and Send to Bulk as Trending.",
};
const HIGHLIGHTS_NONE = {
  title: "Highlights",
  text: "Click a story to view it full size (← → through the highlight, with sound). ↓ on a tile downloads that one file; Download all saves the highlight as one zip — copied to your storage first, originals untouched.",
};

/** a profile library's URL: the network only when given, the tab and the status only when not the default */
const libraryQs = (handle: string, network: string | undefined, library: TrendingProfileTab, status?: TrendingStatusFilter): string =>
  `scope=profiles&profile=${encodeURIComponent(handle)}${network ? `&network=${encodeURIComponent(network)}` : ""}${library !== "reels" ? `&kind=${library}` : ""}${status && status !== "todo" ? `&status=${status}` : ""}`;

export default function TrendingPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const search0 = params.toString();
  const view = useMemo(() => viewOf(search0), [search0]);
  const { filters, profile } = view;
  const lib = view.library;
  const src: FeedSource =
    view.scope === "trending"
      ? { kind: "trending", filters }
      : profile && lib !== "highlights"
        ? { kind: "profile", ...profile, library: lib, status: filters.status }
        : { kind: "none" };
  const feed = useTrending(src);
  const prof = useProfiles(view.scope === "profiles");
  const { meta, error: metaError, retry: retryMeta } = useTrendingMeta();
  const [searchText, setSearch] = useState("");
  const search = view.scope === "trending" ? searchText : "";
  const [sel, setSel] = useState<TrendingItem | null>(null);
  const now = useNow(30_000);
  const phone = useIsPhone();
  const cards = view.scope === "profiles" && !profile;
  // Done by: the Model chip's model (Trending only), and every model the pickers offer
  const modelX = view.scope === "trending" ? filters.model : undefined;
  const allModels = useMemo(() => (meta?.models ?? []).map((m) => m.id), [meta]);
  // the markets = the distinct countries of the followed profiles (a new market appears by itself)
  const markets = useMemo(
    () => [...new Set((prof.profiles ?? []).map((p) => p.country.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))].sort(),
    [prof.profiles],
  );
  const shownProfiles = useMemo(
    () => (prof.profiles && view.market ? prof.profiles.filter((p) => p.country.toUpperCase() === view.market) : prof.profiles),
    [prof.profiles, view.market],
  );

  // the multi-select: over what the grid shows (the search applied), in its order
  const visible = useMemo(() => (cards ? [] : (feed.items ?? []).filter((i) => matchesSearch(i, search))), [cards, feed.items, search]);
  const visibleIds = useMemo(() => visible.map((i) => i.id), [visible]);
  const { picked, pick, none, setPicked } = useRangeSelect(visibleIds);
  const picks = visible.filter((i) => picked.has(i.id));

  // a model's list — and a profile library under Todo / Done — is split here: a loaded page that shows nothing →
  // the next one, by itself
  const split = !!modelX || (!!profile && (filters.status ?? "todo") !== "all");
  const autoMore = split && !!feed.items && visible.length === 0 && feed.hasMore && !feed.loadingMore && !feed.reloading && !feed.error;
  const { loadMore } = feed;
  useEffect(() => {
    if (autoMore) queueMicrotask(loadMore);
  }, [autoMore, loadMore, feed.items]);

  // back from Bulk: what the last Send left selected
  useEffect(() => {
    queueMicrotask(() => {
      const ids = takePicked();
      if (ids.length) setPicked(new Set(ids));
    });
  }, [setPicked]);

  // esc: none · ⌘A: every visible tile (not while typing; the lists' own esc closes them first)
  useEffect(() => {
    if (phone) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.key === "Escape" && picked.size && !document.querySelector(".rs-popover")) {
        none();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && visibleIds.length) {
        e.preventDefault();
        setPicked(new Set(visibleIds));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phone, picked, none, setPicked, visibleIds]);

  // the panel shows the live item (a mark, a poll) — or the one clicked, if a filter took it away
  const live = cards ? null : sel ? (feed.items?.find((i) => i.id === sel.id) ?? sel) : null;
  const status = filters.status ?? "todo";
  const filtered = view.scope === "trending" && !!(filters.type || filters.status || filters.country || filters.network || filters.tag || filters.model || filters.added_by);

  /** another view: another set of tiles (the selection and the panel clear) */
  const go = (qs: string, push = false) => {
    none();
    setSel(null);
    const url = `${pathname}${qs ? `?${qs}` : ""}`;
    if (push) router.push(url, { scroll: false });
    else router.replace(url, { scroll: false });
  };
  const setFilters = (patch: Partial<TrendingFilters>) => go(querySearch(filtersOf(querySearch({ ...filters, ...patch }))));
  const setScope = (s: Scope) => {
    if (s === view.scope && !profile) return;
    if (s === "profiles") {
      try {
        if (view.scope === "trending") sessionStorage.setItem(TRENDING_QS_KEY, search0);
      } catch {}
      go("scope=profiles", true);
    } else {
      let qs = "";
      try {
        qs = sessionStorage.getItem(TRENDING_QS_KEY) ?? "";
      } catch {}
      go(querySearch(filtersOf(qs)), true);
    }
  };
  const openProfile = (p: TrendingProfile) => {
    // the network only when the same handle is followed on two networks
    const twice = (prof.profiles ?? []).filter((x) => x.handle === p.handle).length > 1;
    go(libraryQs(p.handle, twice ? p.network : undefined, "reels"), true);
  };
  const shown = profile ? (prof.profiles ?? []).find((p) => p.handle === profile.handle && (!profile.network || p.network === profile.network)) : null;
  // highlights: Instagram only — the network from the URL, else the profiles list's (nothing asked before it is known)
  const net = profile?.network ?? shown?.network;
  const tiktok = net === "tiktok";
  const netKnown = !!profile && (!!profile.network || prof.profiles !== null || !!prof.error);
  const hl = useHighlights(profile && netKnown && !tiktok ? { handle: profile.handle, ...(net ? { network: net } : {}) } : null);
  const onHl = !!profile && lib === "highlights";
  // the library's counts: the profile's (the cards' list), else the open library's total once it loaded; highlights:
  // the highlights answer's total
  const libCount = (l: TrendingProfileTab): number | null =>
    l === "highlights"
      ? tiktok || !hl.data
        ? null
        : hl.data.total
      : shown
        ? l === "posts"
          ? shown.post_count
          : shown.reel_count
        : view.library === l && feed.items
          ? feed.total
          : null;
  const setLibrary = (l: TrendingProfileTab) => {
    if (profile && l !== view.library) go(libraryQs(profile.handle, profile.network, l, filters.status));
  };
  const setLibraryStatus = (st: TrendingStatusFilter) => {
    if (profile && st !== status) go(libraryQs(profile.handle, profile.network, view.library, st));
  };
  // a library's empty box: nothing at all yet, still looking further back (the split), or none in this tab
  const libEmpty = !profile
    ? undefined
    : feed.total === 0
      ? `No ${view.library} from @${profile.handle} yet.`
      : split && (feed.hasMore || feed.loadingMore)
        ? "Looking further back…"
        : status === "done"
          ? `None of @${profile.handle}'s ${view.library} is done yet.`
          : `Nothing to do — every one of @${profile.handle}'s ${view.library} is done.`;

  const at = cards ? prof.at : onHl ? hl.at : feed.updatedAt;
  const busy = cards ? false : onHl ? hl.loading && !!hl.data : feed.reloading;
  const upd = busy ? "updating…" : at ? `updated ${relTime(new Date(at).toISOString(), Math.max(now, at))} · ↻` : "↻";
  const mock = feed.source === "mock" || prof.source === "mock" || hl.source === "mock";
  const readError = cards ? prof.error : onHl ? hl.error : feed.error;

  return (
    <>
      <div className="st-head">
        <span className="st-title">Trending</span>
        <span className="st-sub">{view.scope === "trending" ? "reels and carousels from the agency feed" : "the profiles the agency follows"}</span>
        <span className="st-spacer" />
        <span className="st-tr-upd">
          <span
            className={`st-tr-src ${mock ? "mock" : readError ? "off" : "on"}`}
            title={
              mock
                ? "TRENDING_API_URL / TRENDING_API_KEY aren't set — a stand-in feed built from your own storage"
                : readError
                  ? "Ascensus didn't answer the last read — Retry below"
                  : "Connected to Ascensus — the agency's trending feed and followed profiles"
            }
          >
            <AscensusGlyph size={11} />
            Ascensus
            <i className="dot" />
            {mock ? "stand-in" : readError ? "offline" : "connected"}
          </span>
          <button type="button" className="st-link" disabled={busy} title="refresh now" onClick={cards ? prof.reload : onHl ? hl.reload : feed.reload}>
            {upd}
          </button>
        </span>
      </div>
      <div className="st-hbar st-tr-bar">
        {SCOPES.map((sc) => (
          <button
            key={sc.value}
            type="button"
            className={`st-pill ${view.scope === sc.value ? "on" : ""}`}
            aria-pressed={view.scope === sc.value}
            data-scope={sc.value}
            onClick={() => setScope(sc.value)}
          >
            {sc.label}
          </button>
        ))}
        {view.scope === "trending" && (
          <>
            <span className="st-seg st-hfilter" role="group" aria-label="Type" data-seg="type">
              {TYPES.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  className={filters.type === t.value ? "on" : ""}
                  aria-pressed={filters.type === t.value}
                  onClick={() => setFilters({ type: t.value })}
                >
                  {t.label}
                </button>
              ))}
            </span>
            <StatusSeg value={status} onChange={(st) => setFilters({ status: st === "todo" ? undefined : st })} />
            <TrendingFilterChips filters={filters} meta={meta} metaError={metaError} onRetryMeta={retryMeta} onChange={setFilters} />
            <span className="st-spacer" />
            <label className="st-hsearch">
              <SearchGlyph />
              <input type="search" placeholder="Handle, caption or tag" value={searchText} onChange={(e) => setSearch(e.target.value)} />
            </label>
          </>
        )}
        {cards && markets.length > 0 && (
          <span className="st-seg st-hfilter" role="group" aria-label="Market" data-seg="market">
            <button type="button" className={view.market ? "" : "on"} aria-pressed={!view.market} onClick={() => go("scope=profiles")}>
              All markets
            </button>
            {markets.map((m) => (
              <button
                key={m}
                type="button"
                className={view.market === m ? "on" : ""}
                aria-pressed={view.market === m}
                onClick={() => go(`scope=profiles&country=${m}`)}
              >
                {m}
              </button>
            ))}
          </span>
        )}
        {profile && (
          <span className="st-tr-crumb">
            <button type="button" className="st-link" onClick={() => setScope("profiles")} title="back to the profiles">
              Profiles
            </button>
            <span className="sep">›</span>
            <b>@{profile.handle}</b>
            {LIBRARIES.map(({ value, one, many }) => {
              const c = libCount(value);
              // "· 257 reels · 225 posts · 3 highlights" — posts and highlights left out at 0 (the cards' rule)
              return c === null || (value !== "reels" && c === 0) ? null : (
                <span key={value} className="n">
                  · <span className="num">{c.toLocaleString()}</span> {c === 1 ? one : many}
                </span>
              );
            })}
          </span>
        )}
      </div>
      {profile && (
        <div className="st-hbar st-tr-libbar">
          <span className="st-seg" role="group" aria-label="Library" data-seg="library">
            {LIBRARIES.map((l) => {
              const c = libCount(l.value);
              // TikTok: no highlights there — the item stays, disabled, and says why (unless the URL already opened it)
              const off = l.value === "highlights" && tiktok && view.library !== l.value;
              return (
                <button
                  key={l.value}
                  type="button"
                  className={view.library === l.value ? "on" : ""}
                  aria-pressed={view.library === l.value}
                  data-library={l.value}
                  disabled={off}
                  title={l.value === "highlights" && tiktok ? "Instagram only — TikTok profiles have no highlights" : undefined}
                  onClick={() => setLibrary(l.value)}
                >
                  {l.label}
                  {c !== null && <span className="num">{c.toLocaleString()}</span>}
                </button>
              );
            })}
          </span>
          <span className="st-tr-hint">{onHl && tiktok ? "Instagram only." : LIBRARIES.find((l) => l.value === view.library)?.hint}</span>
          {!onHl && <StatusSeg value={status} onChange={setLibraryStatus} />}
        </div>
      )}
      <div className="st-hbody">
        {cards ? (
          <ProfileCards profiles={shownProfiles} error={prof.error} now={now} onOpen={openProfile} onRetry={prof.reload} />
        ) : onHl && profile ? (
          <TrendingHighlights handle={profile.handle} {...(net ? { network: net } : {})} tiktok={tiktok} state={hl} now={now} />
        ) : (
          <TrendingGrid
            items={feed.items}
            // a split library can't know how many matches are left: plain "Load more"
            total={profile && split ? (feed.items?.length ?? 0) : feed.total}
            search={search}
            selId={live?.id ?? null}
            onSelect={setSel}
            hasMore={feed.hasMore}
            loadingMore={feed.loadingMore}
            onLoadMore={feed.loadMore}
            error={feed.error}
            onRetry={feed.reload}
            filtered={filtered}
            {...(profile ? { emptyText: libEmpty, groupBy: "month" as const } : {})}
            onClearSearch={() => setSearch("")}
            onClearFilters={() => go("")}
            picked={picked}
            onPick={phone ? undefined : pick}
            {...(modelX ? { doneFor: modelX } : {})}
          />
        )}
        {!phone && picks.length > 0 && (
          <TrendingSelbar
            picks={picks}
            onDone={none}
            onGone={(id) => {
              feed.drop(id);
              if (sel?.id === id) setSel(null);
            }}
            setStatusMany={feed.setStatusMany}
            markSent={feed.markSent}
            {...(modelX ? { modelX } : {})}
            allModels={allModels}
            setModelsDoneMany={feed.setModelsDoneMany}
            {...(profile ? { zipName: profile.handle } : {})}
          />
        )}
      </div>
      <TrendingRail
        key={live?.id ?? "none"}
        item={live}
        meta={meta}
        {...(view.scope === "profiles" ? { none: onHl && !tiktok ? HIGHLIGHTS_NONE : PROFILES_NONE } : {})}
        onClose={() => setSel(null)}
        onStatus={feed.setStatus}
        onModelsDone={feed.setModelsDone}
        onSent={(list) => feed.markSent(list)}
        {...(modelX ? { modelX } : {})}
        onGone={(id) => {
          feed.drop(id);
          setSel(null);
        }}
        onTag={(slug) => (view.scope === "trending" ? setFilters({ tag: slug }) : go(`tag=${encodeURIComponent(slug)}`, true))}
      />
      <ToastHost />
    </>
  );
}
