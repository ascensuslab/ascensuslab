"use client";

// Trending's reels grid (slice U6, 2026-10-12 — Hairline README §7 "Reels grid", Trending.dc.html's tile; round 7
// CHANGES §9 "Reel tile chip"; the phone package's CHANGES §6 "Reel tile"). The Feed's grid geometry (U1's
// feedItems: tileFlex + the filler — FeedGrid's tile is the Feed's own, with no room for these overlays), 9:16 only:
// rows at [130, 170, 220, 280, 350] px, squares N [16, 13, 10, 8, 6]; the phone 3 across, fixed.
// Per tile, white over the media: the 76 px bottom gradient, the platform glyph top-left (never the word), OUR
// character's chip at left 6 / top 30 (avatar 16 + our name; the agency's name never), the Done badge top-right with
// "Recreated in run fde5" / "Recreated", two #tags above the bottom line (a click filters by that tag — desktop only;
// the phone's tag line is not tappable), "▶ 4.1M" bottom-left (only when the feed carries views) and the region code
// bottom-right. A click opens the lightbox; the open one is outlined.
// Media: the agency's poster still (VideoStill: the poster <img>, the capped first-frame probe without one; muted hover
// play on the desktop, as the Feed).

import VideoStill from "@/components/ui/VideoStill";
import { ROW_FILLER, tileFlex } from "@/components/feed/feedItems";
import { PLATFORM_PATH, TR_COPY, TR_ROW_H, TR_SQUARE_N, tileOf, type Platform, type ReelRow } from "@/components/trending/trendingModel";

export function PlatformGlyph({ platform, size = 15, sw = 2 }: { platform: Platform; size?: number; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PLATFORM_PATH[platform]} />
    </svg>
  );
}

const TICK = "M5 12.5l4.5 4.5L19 7.5";

export function ReelTileView({ r, square, h, open, phone, tagName, onOpen, onTag }: {
  r: ReelRow;
  square: boolean;
  h: number;
  open: boolean;
  phone: boolean;
  tagName?: (slug: string) => string;
  onOpen?: (key: string) => void;
  onTag?: (slug: string) => void;
}) {
  const t = tileOf(r, tagName);
  const m = r.item.media[0];
  const style = phone ? undefined : { ...(square ? {} : { flex: tileFlex(9 / 16, h) }), aspectRatio: square ? "1 / 1" : "9 / 16" };
  const body = (
    <>
      {/* a carousel's slide is a picture: its own file, no poster convention (Daniel, 2026-10-13: the tiles came up gray) */}
      {m?.url && m.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- the agency's picture, lazy; never re-encoded
        <img className="tr-media" src={m.url} alt="" loading="lazy" decoding="async" />
      ) : m?.url ? (
        <VideoStill src={m.url} poster={m.poster_url} thumbWidth={400} hoverPlay={!phone} className="tr-media" />
      ) : null}
      <span className="tr-grad" aria-hidden="true" />
      {r.item.type === "carousel" && r.item.media.length > 1 && <span className="tr-stack">1/{r.item.media.length}</span>}
      {t.platform && (
        <span className="tr-pf" title={phone ? undefined : t.platformName}>
          <PlatformGlyph platform={t.platform} size={phone ? 14 : 15} />
        </span>
      )}
      {t.chip && (
        <span className="tr-ch" title={t.chip.tip}>
          {t.chip.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={t.chip.avatar} alt="" loading="lazy" />
          ) : (
            <i />
          )}
          <span className="nm">{t.chip.name}</span>
        </span>
      )}
      {t.done && (
        <span className="tr-done" title={t.doneTip}>
          <svg width={phone ? 8 : 9} height={phone ? 8 : 9} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={TICK} />
          </svg>
          {TR_COPY.done}
        </span>
      )}
      {t.tags.length > 0 &&
        (phone ? (
          <span className="tr-tags">{t.tags.join(" ")}</span>
        ) : (
          <span className="tr-tags">
            {r.item.tags.slice(0, 2).map((slug, i) => (
              <span
                key={slug}
                className="tg"
                title={TR_COPY.showOnly(t.tags[i])}
                onClick={(e) => {
                  e.stopPropagation();
                  onTag?.(slug);
                }}
              >
                {t.tags[i]}
              </span>
            ))}
          </span>
        ))}
      {t.views && (
        <span className="tr-views">
          <svg width={phone ? 7 : 8} height={phone ? 7 : 8} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15l12-7.5z" />
          </svg>
          {t.views}
        </span>
      )}
      {t.region && <span className="tr-rg">{t.region}</span>}
    </>
  );
  const cls = `tr-tile${open ? " open" : ""}`;
  if (phone)
    return (
      <button type="button" className={cls} data-id={r.item.id} aria-label={t.aria} onClick={() => onOpen?.(r.item.id)}>
        {body}
      </button>
    );
  return (
    <div
      className={cls}
      style={style}
      data-id={r.item.id}
      role="button"
      tabIndex={0}
      onClick={() => onOpen?.(r.item.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen?.(r.item.id);
        }
      }}
    >
      {body}
    </div>
  );
}

export default function TrendingReels({ rows, shape, size, phone, openKey, tagName, onOpen, onTag }: {
  rows: readonly ReelRow[];
  shape: "rows" | "square";
  size: number;
  phone: boolean;
  openKey: string | null;
  tagName?: (slug: string) => string;
  onOpen: (key: string) => void;
  onTag: (slug: string) => void;
}) {
  const z = Math.max(0, Math.min(4, Math.round(size)));
  const square = !phone && shape === "square";
  return (
    <div
      className={`tr-grid ${phone ? "phone" : square ? "square" : "rows"}`}
      style={square ? { gridTemplateColumns: `repeat(${TR_SQUARE_N[z]}, minmax(0, 1fr))` } : undefined}
    >
      {rows.map((r) => (
        <ReelTileView key={r.item.id} r={r} square={square} h={TR_ROW_H[z]} open={r.item.id === openKey} phone={phone} tagName={tagName} onOpen={onOpen} onTag={onTag} />
      ))}
      {!square && !phone && <div className="tr-filler" style={{ flex: ROW_FILLER, height: 0 }} />}
    </div>
  );
}
