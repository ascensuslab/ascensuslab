"use client";

// Trending · the grid (2026-09-30, PLAN.md §1–§2): History's Videos body — day groups (.st-day /
// .st-dayh "Today · 3 reels · 2 carousels"), 4-up tiles (.st-tr-grid — Daniel, 2026-09-30: "bigger reels";
// the Studio gallery's 10 px gap / 14 px corners; 3 on phone), "Load 50 more" by the
// feed's cursor, the dashed empty box — with GridTile tiles. Tiles are 9:16 like History's (TILE_ASPECT).
// The agency's files are not on our storage, so no thumbnail transform: a reel is its poster (or its
// first frame, <video preload="metadata">, when the feed has no poster; the black ▶ tile when neither
// loads) and plays muted on hover (VideoStill — INSTANT, 2026-10-06: the poster is an <img>, the first-frame
// probe waits for the viewport and a slot; it was LazyVideo, a <video> per visible tile); a carousel is slide 1
// with the "▣ 1/n" badge. The ▶ /
// stack badge sits top-right, the network glyph bottom-left (no words; it gives way to the hover meta
// "@handle · US · instagram"; a network without a glyph — anything past instagram / tiktok / telegram —
// is only that word). Done items are dimmed. A mock item with no file is a skeleton tile.
// Search is client-side over the loaded pages (handle / caption / tags).
// Multi-select (2026-09-30): GridTile's pick — the check (hover; always shown while anything is picked),
// ⌘ / ctrl-click toggles, ⇧-click adds the range (TrendingPage's useRangeSelect); a picked tile has the
// .on look (History's ring). A plain click still opens the panel. No pick on phone (`onPick` undefined).
// Done by (2026-09-30): the models that have done it as ONE small mono pill bottom-left beside the network
// glyph ("Elena · Aria", 3 at most then "+n"), gone on hover with the glyph (the hover meta takes the corner).
// Such an item is NOT dimmed — only a retired one (status done) is; with a model chosen (`doneFor`), an
// item done for that model is.
// Month groups (2026-10-02, Fable): a profile's library (reels and posts) is a back catalogue — one item per
// day — so it groups by MONTH ("September 2026 · 12 carousels", `groupBy="month"`); Trending keeps its days.

import GridTile from "@/components/ui/GridTile";
import VideoStill from "@/components/ui/VideoStill";
import { dayLabel, groupByDay, monthKey } from "@/components/history/useHistoryData";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { doneByText, fmtClock, matchesSearch } from "@/lib/trending/format";
import { TRENDING_PAGE_SIZE, type TrendingItem, type TrendingMedia } from "@/lib/trending/types";
import { NetworkGlyph, StackGlyph, hasNetworkGlyph } from "@/components/trending/icons";

/** the tile's box — History's 9:16 (reels are 9:16; a carousel's 4:5 slide is cropped at the sides) */
export const TILE_ASPECT = 9 / 16;

/** one file as a grid still: an image, or a video (poster → first frame → nothing: the black tile) */
export function MediaStill({ m, width = 400 }: { m: TrendingMedia; width?: 64 | 200 | 400 }) {
  if (m.kind === "video") return <VideoStill src={m.url} poster={m.poster_url} thumbWidth={width} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(m.url, width)} onError={thumbFallback} alt="" loading="lazy" draggable={false} />;
}

function Tile({
  it,
  cur,
  onSelect,
  picked,
  pickVisible,
  onPick,
  dim,
}: {
  it: TrendingItem;
  cur: boolean;
  onSelect: () => void;
  picked: boolean;
  pickVisible: boolean;
  onPick?: (shift: boolean) => void;
  /** retired, or done for the chosen model */
  dim: boolean;
}) {
  const m0 = it.media[0];
  const empty = !m0?.url;
  const reel = it.type === "reel";
  return (
    <div className={`st-tr-cell${dim ? " done" : ""}`} data-trending-id={it.id} data-type={it.type} data-status={it.status} data-source={it.source ?? ""} data-models={it.models.join(",")} data-done-by={it.models_done.join(",")}>
      <GridTile
        aspect={TILE_ASPECT}
        current={cur}
        selected={picked}
        onPick={onPick}
        pickVisible={pickVisible}
        skel={empty}
        meta={
          // two lines on a narrow tile (the .sep only reads in the text: "@handle · US · instagram")
          <>
            <span className="h">{it.author_handle}</span>
            <span className="sep"> · </span>
            <span className="w">
              {it.country ? `${it.country} · ` : ""}
              {it.network}
            </span>
          </>
        }
        title={`${it.author_handle} · ${reel ? "reel" : `carousel of ${it.media.length}`}${it.status === "done" ? " · done" : ""}`}
        onOpen={onSelect}
        renderMedia={() => (m0 && !empty ? <MediaStill m={m0} /> : null)}
      >
        <span className="st-badge num st-tr-len">
          {reel ? (
            <>▶{m0?.duration_seconds ? ` ${fmtClock(m0.duration_seconds)}` : ""}</>
          ) : (
            <>
              <StackGlyph /> 1/{it.media.length}
            </>
          )}
        </span>
        {hasNetworkGlyph(it.network) && (
          <span className="st-badge st-tr-net" aria-label={it.network}>
            <NetworkGlyph network={it.network} />
          </span>
        )}
        {it.models_done.length > 0 && (
          <span className={`st-badge num st-tr-doneby${hasNetworkGlyph(it.network) ? "" : " first"}`} title={`done by ${it.models_done.join(", ")}`}>
            {doneByText(it.models_done)}
          </span>
        )}
      </GridTile>
    </div>
  );
}

/** the grid's groups: History's day groups, or calendar months (the rows are newest first, so a run of one key is one group) */
function groupsOf(items: TrendingItem[], by: "day" | "month"): { key: string; label: string; rows: TrendingItem[] }[] {
  if (by === "day") return groupByDay(items, (i) => i.created_at).map((g) => ({ ...g, label: dayLabel(g.key) }));
  const out: { key: string; label: string; rows: TrendingItem[] }[] = [];
  for (const it of items) {
    const k = monthKey(it.created_at);
    const last = out[out.length - 1];
    if (last && last.key === k) last.rows.push(it);
    else out.push({ key: k, label: new Date(it.created_at).toLocaleDateString("en-GB", { month: "long", year: "numeric" }), rows: [it] });
  }
  return out;
}

function dayMeta(items: TrendingItem[]): string {
  const reels = items.filter((i) => i.type === "reel").length;
  const cars = items.length - reels;
  return [
    reels ? `${reels} reel${reels === 1 ? "" : "s"}` : null,
    cars ? `${cars} carousel${cars === 1 ? "" : "s"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function TrendingGrid({
  items,
  total,
  search,
  selId,
  onSelect,
  hasMore,
  loadingMore,
  onLoadMore,
  error,
  onRetry,
  filtered,
  onClearSearch,
  onClearFilters,
  picked,
  onPick,
  emptyText,
  doneFor,
  groupBy = "day",
}: {
  items: TrendingItem[] | null;
  total: number;
  search: string;
  selId: string | null;
  onSelect: (it: TrendingItem) => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  error: string | null;
  onRetry: () => void;
  /** any filter beyond the default (Todo, every type) is set */
  filtered: boolean;
  onClearSearch: () => void;
  onClearFilters: () => void;
  /** the multi-select (ids) */
  picked: ReadonlySet<string>;
  /** pick / unpick one (shift = the range); undefined = no multi-select (phone) */
  onPick?: (id: string, shift: boolean) => void;
  /** the empty box's line when nothing is filtered (a profile's library says whose) */
  emptyText?: string;
  /** the Model chip's model: an item done for it is dimmed (undefined = All models: retired only) */
  doneFor?: string;
  /** "day" (Trending, the default) or "month" (a profile's library — a back catalogue) */
  groupBy?: "day" | "month";
}) {
  const errLine = error && (
    <div className="st-tr-err" role="alert">
      <span>{error}</span>
      <button type="button" className="st-link" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
  if (items === null) {
    return (
      <>
        {errLine}
        {!error && (
          <div className="st-hempty">
            <b>Loading…</b>
          </div>
        )}
      </>
    );
  }
  const visible = items.filter((i) => matchesSearch(i, search));
  if (visible.length === 0) {
    return (
      <>
        {errLine}
        <div className="st-hempty">
          <b>
            {items.length > 0 && search
              ? `No matches for “${search}”.`
              : filtered
                ? "Nothing in the feed for these filters."
                : (emptyText ?? "Nothing to do — the feed is empty.")}
          </b>
          <span>{search && items.length > 0 ? "search looks at the loaded pages: handle, caption, tags" : "new reels and carousels land here as the agency adds them"}</span>
          {search && items.length > 0 ? (
            <button type="button" className="st-btn" onClick={onClearSearch}>
              Clear search
            </button>
          ) : (
            filtered && (
              <button type="button" className="st-btn" onClick={onClearFilters}>
                Clear filters
              </button>
            )
          )}
        </div>
        {hasMore && search && (
          <button type="button" className="st-btn st-loadmore" disabled={loadingMore} onClick={onLoadMore}>
            {loadingMore ? "Loading…" : "Search the next page too"}
          </button>
        )}
      </>
    );
  }
  const left = Math.max(0, total - items.length);
  return (
    <>
      {errLine}
      {groupsOf(visible, groupBy).map((g) => (
        <section key={g.key} className="st-day" data-group={groupBy}>
          <div className="st-dayh">
            <b>{g.label}</b>
            <span>{dayMeta(g.rows)}</span>
          </div>
          <div className="st-tr-grid">
            {g.rows.map((it) => (
              <Tile
                key={it.id}
                it={it}
                cur={selId === it.id}
                onSelect={() => onSelect(it)}
                picked={picked.has(it.id)}
                pickVisible={picked.size > 0}
                onPick={onPick ? (shift) => onPick(it.id, shift) : undefined}
                dim={it.status === "done" || (!!doneFor && it.models_done.includes(doneFor))}
              />
            ))}
          </div>
        </section>
      ))}
      {hasMore && (
        <button type="button" className="st-btn st-loadmore" disabled={loadingMore} onClick={onLoadMore}>
          {loadingMore ? "Loading…" : left > 0 ? `Load ${Math.min(TRENDING_PAGE_SIZE, left)} more` : "Load more"}
        </button>
      )}
    </>
  );
}
