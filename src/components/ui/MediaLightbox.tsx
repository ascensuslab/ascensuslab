"use client";

// THE lightbox (drop 12 §7) — one component for every full-size view in the
// app. Studio's anatomy blessed: dark stage (#08080a both themes, the one
// deliberate non-token surface) · glass top bar · filmstrip · collapsible
// 320px meta rail (`i` toggles; pages choose the default). Canonical keys:
//   ← → prev/next · esc close · space play · D download · R reuse ·
//   i inspector · ⇧← first
// Pages feed items and own their rail/footer content; page-specific keys
// (bulk's 1–9 repeat jump) come in through extraKeys.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { VIDEO_URL_RE } from "@/lib/media";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";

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
  railFoot,
  railDefaultOpen = true,
  onReuse,
  extraKeys,
  keysLine,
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
  railFoot?: (item: LightboxItem) => ReactNode;
  railDefaultOpen?: boolean;
  onReuse?: (item: LightboxItem) => void;
  /** page-specific keys; return true when handled */
  extraKeys?: (e: KeyboardEvent, item: LightboxItem) => boolean;
  keysLine?: string;
}) {
  const open = openId !== null;
  const idx = items.findIndex((it) => it.id === openId);
  const item = idx >= 0 ? items[idx] : undefined;
  const [railOpen, setRailOpen] = useState(railDefaultOpen);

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
  const isVideo = item.video ?? (url ? VIDEO_URL_RE.test(url) : false);
  const showRail = railOpen && Boolean(renderRail || railFoot);
  const keys = keysLine ??
    `← → prev/next · esc close${isVideo ? " · space play" : ""} · i inspector · D download${onReuse ? " · R reuse" : ""}`;

  return (
    <div className={`rs-lightbox ${showRail ? "" : "norail"}`}>
      <div className="rs-lb-stagewrap">
        <div className="rs-lb-top">
          <span>{topLeft ? topLeft(item) : item.id.slice(0, 4)}</span>
          <span className="rs-lb-kind">{kindLabel ? kindLabel(item) : isVideo ? "video" : "image"}</span>
          <span>
            {idx + 1} / {items.length}
            {topContext ? ` · ${topContext}` : ""}
          </span>
          <div className="rs-glassacts">
            {url && <span onClick={() => downloadUrl(url)}>Download</span>}
            <span onClick={() => setRailOpen((o) => !o)}>Info · i</span>
            <span onClick={() => onOpen(null)}>Close · esc</span>
          </div>
        </div>
        <div className="rs-lb-stage">
          {url ? (
            isVideo ? (
              <video ref={videoRef} src={url} controls loop playsInline autoPlay muted />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt="" />
            )
          ) : (
            <span
              className="rs-mono"
              style={{ color: "rgba(255,255,255,.5)", fontSize: "var(--rs-t-chip)", textTransform: "uppercase", letterSpacing: ".1em" }}
            >
              {item.statusWord ?? "…"}
            </span>
          )}
          {idx > 0 && (
            <button type="button" className="rs-lb-nav prev" onClick={() => onOpen(items[idx - 1].id)}>
              ‹
            </button>
          )}
          {idx < items.length - 1 && (
            <button type="button" className="rs-lb-nav next" onClick={() => onOpen(items[idx + 1].id)}>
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
          <div className="rs-lb-foot">
            {railFoot?.(item)}
            <span className="rs-lb-keys">{keys}</span>
          </div>
        </aside>
      )}
    </div>
  );
}
