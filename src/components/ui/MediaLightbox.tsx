"use client";

// THE lightbox (drop 12 §7; Stone redesign 2026-09 "Screen: Lightbox") — one component for every
// full-size view in the app. Stage #0a0908 in BOTH themes (the one deliberate non-token
// surface) · glass top bar (short id, title, keys, Download original, ✕) · the media centred
// (videos 9:16-high, 680 px max; images keep their ratio) · filmstrip · a 340 px glass rail
// (`i` toggles; pages choose the default). This is the only place in the app with sound: the
// stage video has native controls and is never muted. Canonical keys:
//   ← → prev/next · esc close · space play · D download · R reuse · i rail · ⇧← first
// Pages feed items and own their rail/footer content; page-specific keys (bulk's 1–9 repeat
// jump) come in through extraKeys. The whole overlay carries data-theme="dark" + the Stone dark
// tokens (rs.css lightbox section), so rail content written with tokens reads light-on-glass in
// either theme.
// Phone (≤ 700 px, 2026-09-27 — design/handoff-mobile-2026-09-27 M4/M5): one scrolling column on
// black — the video full width first (native controls, sound), the id and "n / m" as scrim chips
// on it, the rail below; the glass top bar and the filmstrip are hidden; a pinned footer carries ✕ ·
// Download · Reuse (the rail's own footer is hidden: Send to Board is desktop only). Swipe left /
// right = → / ←, swipe down on the video = esc.
// renderMedia (2026-09-29): a page may draw an item's stage media itself (Studio's swap rows: the
// stacked strip — studio/SwapCompare); null / undefined = the <img> / <video> above. Nothing else
// changes: the top bar, the keys, the strip, the rail and the phone footer act on `item.url`.
// topExtra (2026-09-29, lightbox-4a): the page's own top-bar bits after the keys line (the swap's
// "2 / 4" and its Compare pill); desktop only, like the whole top bar.

import { useEffect, useRef, useState, type ReactNode, type TouchEvent as ReactTouchEvent } from "react";
import { VIDEO_URL_RE } from "@/lib/media";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import { useIsPhone } from "@/lib/useIsPhone";

export type LightboxItem = {
  id: string;
  /** full-size media URL; absent → the stage shows statusWord */
  url?: string | null;
  video?: boolean;
  /** stage text when there is no media ("generating", "failed — …") */
  statusWord?: string;
  /** filmstrip thumb override (defaults to url at width 200) */
  thumb?: string | null;
  /** video poster — when set, the filmstrip never mounts a <video> for it */
  poster?: string | null;
};

// Filmstrip video thumb. NEVER plays (the stage owns motion); with a poster it
// is a plain 200px image, without one it mounts a paused metadata-preload
// <video> only while scrolled into view — before this, every video item in the
// strip was a full-res autoplaying loop (~100 simultaneous decodes on a
// video-heavy History page, 2026-08-16).
function ThumbVideo({ url, poster }: { url: string; poster?: string | null }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (poster || !ref.current) return;
    const io = new IntersectionObserver(
      ([e]) => setSeen(e.isIntersecting),
      { rootMargin: "120px" },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [poster]);
  return (
    <span ref={ref} style={{ position: "absolute", inset: 0 }}>
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(poster, 200)} onError={thumbFallback} alt="" loading="lazy" />
      ) : seen ? (
        <video src={url} muted playsInline preload="metadata" />
      ) : null}
      <span className="rs-vbadge">▶</span>
    </span>
  );
}

export default function MediaLightbox({
  items,
  openId,
  onOpen,
  topLeft,
  kindLabel,
  topContext,
  renderRail,
  renderMedia,
  topExtra,
  railFoot,
  railDefaultOpen = true,
  onReuse,
  extraKeys,
  keysLine,
  title,
}: {
  items: LightboxItem[];
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** top-bar left slot (short id) */
  topLeft?: (item: LightboxItem) => ReactNode;
  kindLabel?: (item: LightboxItem) => string;
  /** "filter: all" · "batch e2e-bulk" — after the n/m counter */
  topContext?: string;
  renderRail?: (item: LightboxItem) => ReactNode;
  /** the stage's media for an item in place of the default <img> / <video>; null = the default */
  renderMedia?: (item: LightboxItem) => ReactNode;
  /** top-bar content after the keys line (before ↓ and ✕) */
  topExtra?: (item: LightboxItem) => ReactNode;
  railFoot?: (item: LightboxItem) => ReactNode;
  railDefaultOpen?: boolean;
  onReuse?: (item: LightboxItem) => void;
  /** page-specific keys; return true when handled */
  extraKeys?: (e: KeyboardEvent, item: LightboxItem) => boolean;
  /** the keys hint in the top bar (default "← → · i · esc") */
  keysLine?: string;
  /** top-bar title ("Aria in IMG_3649 · 480p · 10 s"); default = kindLabel · n / m · topContext */
  title?: (item: LightboxItem) => ReactNode;
}) {
  const open = openId !== null;
  const idx = items.findIndex((it) => it.id === openId);
  const item = idx >= 0 ? items[idx] : undefined;
  const [railOpen, setRailOpen] = useState(railDefaultOpen);
  const phone = useIsPhone();
  // phone: a swipe on the stage (≥ 60 px, mostly one way) = ← → / esc
  const swipe = useRef<{ x: number; y: number } | null>(null);

  // Rebase when the current item leaves the set (filter change, list refresh):
  // clamp to the remembered position instead of closing.
  const lastIdx = useRef(0);
  useEffect(() => {
    if (idx >= 0) {
      lastIdx.current = idx;
    } else if (open) {
      const clamped = items[Math.max(0, Math.min(lastIdx.current, items.length - 1))];
      queueMicrotask(() => onOpen(clamped ? clamped.id : null));
    }
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  // Mouse drag-to-scroll on the filmstrip; >5px suppresses the click.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const onStripPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !stripRef.current) return;
    drag.current = { x: e.clientX, left: stripRef.current.scrollLeft, moved: false };
    stripRef.current.classList.add("dragging");
  };
  const onStripPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !stripRef.current) return;
    const dx = e.clientX - drag.current.x;
    if (Math.abs(dx) > 5) drag.current.moved = true;
    stripRef.current.scrollLeft = drag.current.left - dx;
  };
  const onStripPointerUp = () => {
    stripRef.current?.classList.remove("dragging");
    setTimeout(() => {
      drag.current = null;
    }, 0);
  };
  const stripClickBlocked = () => Boolean(drag.current?.moved);

  useEffect(() => {
    if (!open) return;
    stripRef.current
      ?.querySelector(".cur")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [open, idx]);

  useEffect(() => {
    if (!open || !item) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (extraKeys?.(e, item)) return;
      const go = (n: number) => {
        const next = items[Math.max(0, Math.min(items.length - 1, idx + n))];
        if (next) onOpen(next.id);
      };
      switch (e.key) {
        case "Escape":
          e.preventDefault();
          e.stopPropagation();
          onOpen(null);
          break;
        case "ArrowRight":
          e.preventDefault();
          e.stopPropagation();
          go(1);
          break;
        case "ArrowLeft":
          e.preventDefault();
          e.stopPropagation();
          if (e.shiftKey && items[0]) onOpen(items[0].id);
          else go(-1);
          break;
        case " ":
          if (videoRef.current) {
            e.preventDefault();
            if (videoRef.current.paused) videoRef.current.play();
            else videoRef.current.pause();
          }
          break;
        case "i":
        case "I":
          e.preventDefault();
          setRailOpen((o) => !o);
          break;
        case "r":
        case "R":
          onReuse?.(item);
          break;
        case "d":
        case "D":
          if (item.url) downloadUrl(item.url);
          break;
      }
    };
    // CAPTURE phase: an open overlay owns the keyboard. Registration order on
    // window is fragile (an earlier bubble listener's state flush can mutate
    // the list mid-dispatch and skip us — seen live with trusted keydowns);
    // capture runs first, and stopPropagation keeps page-level Esc/⌘A handlers
    // out of the overlay's business.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, item, idx, items, onOpen, onReuse, extraKeys]);

  if (!open || !item) return null;
  const url = item.url ?? undefined;
  const onTouchStart = (e: ReactTouchEvent) => {
    const t = e.touches[0];
    swipe.current = t ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: ReactTouchEvent) => {
    const from = swipe.current;
    const t = e.changedTouches[0];
    swipe.current = null;
    if (!from || !t) return;
    const dx = t.clientX - from.x;
    const dy = t.clientY - from.y;
    if (Math.abs(dx) >= 60 && Math.abs(dx) > 2 * Math.abs(dy)) {
      const next = items[Math.max(0, Math.min(items.length - 1, idx + (dx < 0 ? 1 : -1)))];
      if (next && next.id !== item.id) onOpen(next.id);
    } else if (dy >= 90 && dy > 2 * Math.abs(dx)) onOpen(null);
  };
  const isVideo = item.video ?? (url ? VIDEO_URL_RE.test(url) : false);
  const showRail = railOpen && Boolean(renderRail || railFoot);
  const media = renderMedia?.(item);
  const keys = keysLine ?? "← → · i · esc";
  const heading =
    title?.(item) ??
    [kindLabel ? kindLabel(item) : isVideo ? "video" : "image", `${idx + 1} / ${items.length}`, topContext]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className={`rs-lightbox ${showRail ? "" : "norail"}`} data-theme="dark" role="dialog" aria-modal="true">
      <div className="rs-lb-stagewrap" onTouchStart={phone ? onTouchStart : undefined} onTouchEnd={phone ? onTouchEnd : undefined}>
        <div className="rs-lb-top">
          <span className="id">{topLeft ? topLeft(item) : item.id.slice(0, 4)}</span>
          <span className="ttl">{heading}</span>
          <span className="sp" />
          <span className="keys">{keys}</span>
          {topExtra?.(item)}
          {url && (
            <button type="button" className="dl" onClick={() => downloadUrl(url)} title="Download the original · D" aria-label="Download the original">
              {/* a download icon instead of the words (Daniel, 2026-09-26) */}
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
              </svg>
            </button>
          )}
          <button type="button" className="x" aria-label="Close" title="Close · esc" onClick={() => onOpen(null)}>
            ✕
          </button>
        </div>
        <div className="rs-lb-stage">
          {phone && (
            <span className="rs-lb-chips">
              <span className="st-badge num">{topLeft ? topLeft(item) : item.id.slice(0, 4)}</span>
              <span className="st-badge num">
                {idx + 1} / {items.length}
              </span>
            </span>
          )}
          {media != null ? (
            media
          ) : url ? (
            isVideo ? (
              // sound + native controls: the only player in the app that is not muted
              <video
                key={url}
                ref={videoRef}
                className="rs-lb-media vid"
                src={url}
                controls
                loop
                playsInline
                autoPlay
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="rs-lb-media" src={url} alt="" />
            )
          ) : (
            <span className="rs-lb-status">{item.statusWord ?? "…"}</span>
          )}
          {idx > 0 && (
            <button type="button" className="rs-lb-nav prev" aria-label="Previous" onClick={() => onOpen(items[idx - 1].id)}>
              ‹
            </button>
          )}
          {idx < items.length - 1 && (
            <button type="button" className="rs-lb-nav next" aria-label="Next" onClick={() => onOpen(items[idx + 1].id)}>
              ›
            </button>
          )}
        </div>
        <div
          className="rs-lb-strip"
          ref={stripRef}
          onPointerDown={onStripPointerDown}
          onPointerMove={onStripPointerMove}
          onPointerUp={onStripPointerUp}
          onPointerLeave={onStripPointerUp}
        >
          {items.map((it) => {
            const tu = it.thumb ?? it.url ?? undefined;
            return (
              <button
                type="button"
                key={it.id}
                className={`th ${it.id === item.id ? "cur" : ""}`}
                onClick={() => {
                  if (!stripClickBlocked()) onOpen(it.id);
                }}
              >
                {tu ? (
                  (it.video ?? VIDEO_URL_RE.test(tu)) ? (
                    <ThumbVideo url={tu} poster={it.poster} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbUrl(tu, 200)} onError={thumbFallback} alt="" loading="lazy" />
                  )
                ) : (
                  <span className="st">{it.statusWord ?? "…"}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {showRail && (
        <aside className="rs-lb-rail">
          <div className="rs-lb-railbody">{renderRail?.(item)}</div>
          {railFoot && <div className="rs-lb-foot">{railFoot(item)}</div>}
        </aside>
      )}
      {phone && (
        <div className="rs-lb-pfoot">
          <button type="button" className="x" aria-label="Close" title="Close" onClick={() => onOpen(null)}>
            ✕
          </button>
          {url && (
            <button type="button" className="dl" onClick={() => downloadUrl(url)} title="Download the original">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
              </svg>
              Download
            </button>
          )}
          {onReuse && (
            <button type="button" className="reuse" onClick={() => onReuse(item)}>
              Reuse
            </button>
          )}
        </div>
      )}
    </div>
  );
}
