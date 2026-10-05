"use client";

// Studio › Video's gallery (docs/REDESIGN_2026-09.md §5 R1 · Studio Photo Stack): 7 tiles a row,
// 9:16, radius 10, gap 6; the first frame (the video's own #t=0.5 metadata frame — never an
// autoplaying grid), "▶ 0:09" top-left, the character chip (16 px face + name) bottom-left.
// Every state renders inside the same box (the grid never reflows). The working card (card 5a,
// "quiet palette", 2026-09-26 — design/handoff-2026-09-26 2/CARD.md) is only colour: the source
// clip's own palette, blurred and drifting (GenTint), from the Generate click (instant feedback:
// enhancing → sending, the optimistic card's stages) through queued · generating · loading (row
// done, frame not drawn yet) — no stage words, no clock (Daniel). A 6 px dot while the tab still
// matters (enhancing / sending), fading at queued. Done: the frame comes into focus out of the
// tint (0.9 s), the ▶ badge carries a green "new" dot until the first hover. Failed: the tint
// goes red, "failed" · the verbatim reason · "nothing charged" (a failed Wan job is never billed
// on the Atlas key); a card that failed before the server took it has a ✕ on hover (no row to
// clear). Rows already finished when the page loaded render as before (no tint, no fade).
// Hover plays muted; sound only in the lightbox. Hover also shows ↓ top-right (cards-2, 2026-09-29):
// the original mp4, the swap tile's button and place (no Reuse here — it stays in the lightbox).
// Click a finished tile → the lightbox. The body keeps 360 px at the bottom for the bar.
// Studio › Image (2026-09-29): the gallery is galleryOf — the videos AND the swap images, newest
// first (byNewest); a swap row is a SwapTile (the ticks card, IMAGE.md §3), everything else a
// VideoTile. The empty state speaks for the tab that is open.
// Grid groups (2026-09-29 — design/handoff-image 3/GALLERY-BATCH.md, turn 6 "Joined, no bars"): a ×n
// swap row is ONE joined group of n cards spanning n columns (SwapTile) — from the moment its card
// exists (uniform, 2026-09-29: pending = n ticks cards moving together, done = its n pictures, so the
// grid never reflows when a batch finishes; batchCount). The grid flows
// strictly newest first, so a batch may break at a row's end and carry on at the next row's start:
// batchPieces walks the list with the column cursor and hands each batch its pieces; the column count
// is read off the grid's computed template (7 on desktop, 3 on phone) and read again on every resize.
// The gallery's gap and the tiles' outside corners are --vgap / --vrad on .st-vgrid (stone.css).
// cap3-history (2026-09-29): batchPieces and useGridCols moved to BatchGroup.tsx unchanged (History and the
// character page flow their grids the same way); batchPieces is re-exported here.
// Studio › Upscale (2026-09-30): the gallery is studioGalleryOf — galleryOf plus the upscales (mode "upscale":
// a pending one has no mp4 yet, so the video test alone would miss it). An upscale is a VideoTile: the video
// card's pending treatment (the source clip's tint), and once done a small "720p · 60fps" badge under the ▶.
// Studio › Carousel (2026-10-04 — design/handoff-image 4/CAROUSEL.md): the gallery has the carousel slides too (one
// row each, mode "carousel"); the slides of one carousel collapse into ONE entry (groupCarousels — at the newest
// slide's place, its slides by idx) drawn as the Image batch's joined group (CarouselGroupTile): batchPieces counts
// it as its slide count, so a carousel of N rows flows across the grid's rows like a ×N batch of one row.

import { useEffect, useRef, useState } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import {
  clipOf,
  isActive,
  isUnsent,
  lengthOf,
  matchesVideoFilter,
  paletteOf,
  stageOf,
  galleryOf,
  subjectsLabel,
  subjectsOf,
  tintStageOf,
} from "@/components/studio/studioJobs";
import GenTint from "@/components/studio/GenTint";
import SwapTile, { DownloadGlyph } from "@/components/studio/SwapTile";
import { batchPieces, useGridCols } from "@/components/studio/BatchGroup";
import { swapLightboxId } from "@/components/studio/SwapCompare";
import { NEUTRAL_PALETTE, clipPalette } from "@/components/studio/cardTint";
import { TileFail } from "@/components/ui/unified";
import { fmtClock } from "@/components/bar/RunColumn";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { downloadUrl } from "@/lib/download";
import { isSwapJob, type Job } from "@/lib/jobs";
import { batchCount } from "@/components/studio/BatchGroup";
import { CarouselGroupTile } from "@/components/carousel/CarouselGroup";
import { carouselOf, groupCarousels, isCarouselJob } from "@/components/carousel/carouselJobs";
import { isUpscaleJob, upscaleBadge, upscaleOf } from "@/components/studio/useUpscale";
import type { CharacterWithAssets } from "@/lib/characters";
import { useIsPhone } from "@/lib/useIsPhone";

// ── media load (R15): ~26 tiles each opening a <video preload="metadata"> at once made the CDN
// drop connections (bursts of net::ERR_CONNECTION_RESET). A tile now mounts its video only when
// it is near the viewport (IntersectionObserver, 400 px margin) AND one of MAX_LOADS slots is free;
// the slot frees when the metadata (or an error) landed, or the tile goes away. ──
const MAX_LOADS = 6;
let inFlight = 0;
const waiting: (() => void)[] = [];
/** Ask for a metadata-load slot; `go` runs when granted. → cancel (a no-op once granted). */
function requestSlot(go: () => void): () => void {
  if (inFlight < MAX_LOADS) {
    inFlight++;
    go();
    return () => {};
  }
  waiting.push(go);
  return () => {
    const k = waiting.indexOf(go);
    if (k >= 0) waiting.splice(k, 1);
  };
}
function releaseSlot() {
  const next = waiting.shift();
  if (next) next();
  else inFlight = Math.max(0, inFlight - 1);
}

/** Newest first, whatever order the feed merged the rows in (2026-09-29): the feed prepends rows it
 *  had not seen (mergeRows), so the video and the swap backfills — two separate reads racing at
 *  mount — could put every video before every image (or the other way round). An optimistic card
 *  is the newest (its click time); a row, its created_at. */
export const byNewest = (list: readonly Job[]): Job[] => [...list].sort((a, b) => b.startedAt - a.startedAt);

/** The Studio's set (the gallery and the lightbox walk it): the videos and the swap images (galleryOf) plus
 *  the upscales — rows and cards alike, a pending one included — in feed order. */
export const studioGalleryOf = (jobs: readonly Job[]): Job[] => {
  const base = new Set(galleryOf(jobs));
  return jobs.filter((j) => base.has(j) || isUpscaleJob(j) || isCarouselJob(j));
};

/** The gallery's row flow (BatchGroup.tsx — re-exported here, where it was first defined). */
export { batchPieces };

/** The card's 4 tint colours: the ones read at the Generate click (the card carries them), else —
 *  a row heard without them, e.g. a reload mid-generation — read now from the row's clip, else
 *  the neutral stone tones. `want` = this tile shows a live tint (never for old rows). */
function useCardPalette(j: Job, want: boolean): readonly string[] {
  const own = paletteOf(j);
  // an upscale's source is params.upscale.sourceUrl (its row has no params.job)
  const src = !own && want ? clipOf(j) || (upscaleOf(j)?.sourceUrl ?? "") : "";
  const [read, setRead] = useState<{ src: string; palette: string[] | null }>({ src: "", palette: null });
  useEffect(() => {
    if (!src) return;
    let alive = true;
    void clipPalette(src).then((palette) => {
      if (alive) setRead({ src, palette });
    });
    return () => {
      alive = false;
    };
  }, [src]);
  return own ?? ((read.src === src && read.palette) || NEUTRAL_PALETTE);
}

function VideoTile({
  j,
  characters,
  onOpen,
  onDismiss,
}: {
  j: Job;
  characters: readonly CharacterWithAssets[];
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  // older rows (SKY, early Wan) carry no settings: the file's own length then
  const [metaLen, setMetaLen] = useState(0);
  const url = j.status === "done" ? j.images?.[0] : undefined;
  const subjects = subjectsOf(j, characters);
  const label = subjectsLabel(subjects);
  const firstFace = subjects[0]?.face ?? "";
  // near the viewport → a slot → the <video> mounts; its metadata (or error) frees the slot
  const tileRef = useRef<HTMLDivElement | null>(null);
  const [granted, setGranted] = useState(false);
  const holding = useRef(false);
  useEffect(() => {
    const el = tileRef.current;
    if (!url || !el || granted) return;
    let cancel: (() => void) | null = null;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || cancel) return;
        cancel = requestSlot(() => {
          holding.current = true;
          setGranted(true);
        });
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancel?.();
    };
  }, [url, granted]);
  useEffect(
    () => () => {
      if (holding.current) {
        holding.current = false;
        releaseSlot();
      }
    },
    [],
  );
  const loaded = () => {
    if (holding.current) {
      holding.current = false;
      releaseSlot();
    }
  };
  const up = upscaleOf(j);
  const len = lengthOf(j) || metaLen || (up?.sourceSeconds ?? 0);
  // R15: once the first frame is drawn into the tile's canvas the <video> goes away — a stalled
  // media download left open per tile is what the CDN reset in bursts (net::ERR_CONNECTION_RESET).
  // Hover mounts a playing (muted) video again; leaving removes it.
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [still, setStill] = useState(false);
  const [hovering, setHovering] = useState(false);
  const drawFrame = (v: HTMLVideoElement) => {
    const c = canvasRef.current;
    const box = tileRef.current;
    if (!c || !box || !v.videoWidth || !v.videoHeight) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(box.clientWidth * dpr));
    const h = Math.max(1, Math.round(box.clientHeight * dpr));
    c.width = w;
    c.height = h;
    // object-fit: cover
    const scale = Math.max(w / v.videoWidth, h / v.videoHeight);
    const dw = v.videoWidth * scale;
    const dh = v.videoHeight * scale;
    try {
      c.getContext("2d")?.drawImage(v, (w - dw) / 2, (h - dh) / 2, dw, dh);
    } catch {
      // nothing drawn: the tile stays black
    }
  };
  const failed = j.status === "error";
  const active = isActive(j);
  const stage = stageOf(j);
  // `live`: this tile saw the job working during this session — the tint, the reveal and the
  // "new" mark are for these only; a row that was already done at load renders as before
  const [live, setLive] = useState(active);
  if (active && !live) setLive(true);
  // the "keep this tab open" dot: while enhancing / sending, then a 1.2 s fade (not on failure)
  const [hadStage, setHadStage] = useState(!!stage);
  if (stage && !hadStage) setHadStage(true);
  const [keepGone, setKeepGone] = useState(false);
  const [tintGone, setTintGone] = useState(false);
  // "new" (session, this tile): a video that finished here, until its first hover
  const [hovered, setHovered] = useState(false);
  const isNew = live && j.status === "done" && !hovered;
  const revealing = live && j.status === "done" && (!url || still);
  const showTint = !tintGone && (failed || (live && (active || j.status === "done")));
  const palette = useCardPalette(j, live);
  const play = () => {
    setHovering(true);
    setHovered(true);
  };
  const stop = () => setHovering(false);
  // phone (2026-09-27): no hover play — a tap opens the lightbox and counts as the "first hover"
  const phone = useIsPhone();
  const openPhone = () => {
    setHovered(true);
    onOpen();
  };
  return (
    <div
      ref={tileRef}
      className={`st-tile st-vtile${url ? " done" : ""}${live ? " live" : ""}`}
      data-id={j.dbId ?? j.id}
      role={url ? "button" : undefined}
      tabIndex={url ? 0 : undefined}
      aria-label={url ? "Open" : undefined}
      onClick={url ? (phone ? openPhone : onOpen) : undefined}
      onKeyDown={(e) => {
        // Enter / Space on the ↓ belong to it
        if (url && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen();
        }
      }}
      onMouseEnter={url && !phone ? play : undefined}
      onMouseLeave={url && !phone ? stop : undefined}
    >
      {url && <canvas ref={canvasRef} className={`st-vstill${revealing ? " reveal" : ""}`} aria-hidden />}
      {url && granted && !still && (
        <video
          key="first-frame"
          className="st-vprobe"
          src={`${url}#t=0.5`}
          preload="auto"
          muted
          playsInline
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setMetaLen(d);
          }}
          onLoadedData={(e) => {
            drawFrame(e.currentTarget);
            loaded();
            setStill(true);
          }}
          onError={() => {
            loaded();
            setStill(true);
          }}
        />
      )}
      {url && hovering && (
        <video
          key="hover"
          ref={(v) => {
            ref.current = v;
            if (v) {
              v.muted = true;
              v.play().catch(() => {});
            }
          }}
          src={url}
          preload="auto"
          muted
          playsInline
          loop
        />
      )}
      {showTint && (
        <GenTint
          palette={palette}
          stage={tintStageOf(j)}
          failed={failed}
          leaving={revealing}
          seed={j.id}
          onGone={() => setTintGone(true)}
        />
      )}
      {hadStage && !failed && !keepGone && (
        <span
          className={`st-vkeep${stage ? "" : " out"}`}
          title="Keep this tab open until the video is queued"
          onAnimationEnd={() => setKeepGone(true)}
        />
      )}
      {failed && <TileFail word="failed" reason={j.error || "the video could not be made"} money="nothing charged" />}
      {failed && isUnsent(j) && (
        <button
          type="button"
          className="st-x"
          title="Dismiss"
          aria-label="Dismiss"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
        >
          ✕
        </button>
      )}
      {len > 0 && !failed && !active && (
        <span className={`st-badge num${live ? " st-vin" : ""}`} style={{ left: 8, top: 8 }}>
          {isNew && <i className="st-vnew" />}▶ {fmtClock(len)}
        </span>
      )}
      {up && !failed && !active && (
        <span className={`st-badge num st-ubadge${live ? " st-vin" : ""}`} style={{ left: 8, top: len > 0 ? 30 : 8 }}>
          {upscaleBadge(up)}
        </span>
      )}
      {url && !failed && !active && !phone && (
        <span className="st-sacts">
          <a
            href={url}
            download
            title="Download the original"
            aria-label="Download the original"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void downloadUrl(url);
            }}
          >
            <DownloadGlyph />
          </a>
        </span>
      )}
      {label && (
        <span className="st-vwho" title={label}>
          {firstFace ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(firstFace, 64)} alt="" onError={thumbFallback} />
          ) : (
            <i />
          )}
          <span className="nm">{label}</span>
        </span>
      )}
    </div>
  );
}

export default function VideoGallery() {
  const s = useStudio();
  const characters = s.video.characters;
  // a carousel's slides are ONE entry (its group) — see the header
  const { list: shown, groups } = groupCarousels(byNewest(studioGalleryOf(s.jobs).filter((j) => matchesVideoFilter(j, s.videoFilter, characters))));
  const image = s.mode === "image" || s.mode === "carousel";
  const upscale = s.mode === "upscale";
  const phone = useIsPhone();
  const [gridRef, cols] = useGridCols(phone ? 3 : 7);
  const pieces = batchPieces(shown, cols, (j) => groups.get(j.id)?.slides.length ?? (isSwapJob(j) ? batchCount(j) : 0));

  return (
    <div className="st-body bar">
      {shown.length === 0 ? (
        <div className="st-vempty">
          <b>{s.videoFilter.kind !== "all" ? "Nothing here" : image ? "No images yet" : "No videos yet"}</b>
          <span>
            {s.videoFilter.kind !== "all"
              ? "Switch the filter to All to see the rest."
              : image
                ? s.mode === "carousel"
                  ? "Add a photo and pick a character below, then Generate."
                  : "Drop a photo and pick a character below, then Generate."
                : upscale
                  ? "Drop a clip below, then Upscale."
                  : "Add a clip and a character below, then Generate."}
          </span>
        </div>
      ) : (
        <div className="st-vgrid" ref={gridRef}>
          {shown.map((j) => {
            const group = groups.get(j.id);
            if (group) {
              const subjects = subjectsOf(j, characters);
              const unsent = group.slides.every(isUnsent);
              return (
                <CarouselGroupTile
                  key={`cg:${group.key}`}
                  group={group}
                  pieces={pieces.get(j.id)}
                  who={{ label: subjectsLabel(subjects) || carouselOf(j)?.characterName || "", face: subjects[0]?.face ?? "" }}
                  phone={phone}
                  onOpen={(k) => s.setLightboxId(swapLightboxId(`cg:${group.key}`, k))}
                  onRetry={(slide) => s.carousel.retrySlide(slide, group.slides)}
                  onDismiss={unsent ? () => group.slides.forEach((x) => s.dismissCard(x.id)) : undefined}
                />
              );
            }
            return isSwapJob(j) ? (
              <SwapTile
                key={j.id}
                j={j}
                characters={characters}
                pieces={pieces.get(j.id)}
                onOpen={(i) => s.setLightboxId(swapLightboxId(j.id, i))}
                onDismiss={() => s.dismissCard(j.id)}
                onRetry={() => s.retrySwap(j)}
              />
            ) : (
              <VideoTile
                key={j.id}
                j={j}
                characters={characters}
                onOpen={() => s.setLightboxId(j.id)}
                onDismiss={() => s.dismissCard(j.id)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
