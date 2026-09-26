"use client";

// Studio › Video's gallery (docs/REDESIGN_2026-09.md §5 R1 · Studio Photo Stack): 7 tiles a row,
// 9:16, radius 10, gap 6; the first frame (the video's own #t=0.5 metadata frame — never an
// autoplaying grid), "▶ 0:09" top-left, the character chip (16 px face + name) bottom-left.
// Every state renders inside the same box (the grid never reflows): enhancing the prompt ·
// sending · queued · generating + elapsed (1.8 s shimmer) · done · failed + the verbatim reason +
// "nothing charged" (a failed Wan job is never billed on the Atlas key). The first two are the
// optimistic card's stages (instant feedback, 2026-09-26: the card appears on the Generate
// click); a card that failed before the server took it has a ✕ on hover (no row to clear).
// Hover plays muted; sound only in the lightbox.
// Click a finished tile → the lightbox. The body keeps 360 px at the bottom for the bar.

import { useEffect, useRef, useState } from "react";
import { useStudio } from "@/components/studio/useStudioState";
import {
  isActive,
  isUnsent,
  lengthOf,
  matchesVideoFilter,
  stageOf,
  subjectsLabel,
  subjectsOf,
  videosOf,
  type JobStage,
} from "@/components/studio/studioJobs";
import { TileFail } from "@/components/ui/unified";
import { fmtClock } from "@/components/bar/RunColumn";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { Job } from "@/lib/jobs";
import type { CharacterWithAssets } from "@/lib/characters";

function fmtElapsed(ms: number): string {
  return fmtClock(Math.max(0, Math.floor(ms / 1000)));
}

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

/** The active tile's words: the optimistic card's stage while it has one, else the row's status. */
const STAGE_WORD: Record<JobStage, string> = { enhancing: "enhancing the prompt", sending: "sending" };
function activeWord(j: Job): string {
  const stage = stageOf(j);
  if (stage) return STAGE_WORD[stage];
  return j.status === "generating" ? "generating" : "queued";
}

function VideoTile({
  j,
  now,
  characters,
  onOpen,
  onDismiss,
}: {
  j: Job;
  now: number;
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
  const len = lengthOf(j) || metaLen;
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
  const play = () => setHovering(true);
  const stop = () => setHovering(false);
  const failed = j.status === "error";
  const active = isActive(j);
  return (
    <div
      ref={tileRef}
      className={`st-tile st-vtile${url ? " done" : ""}`}
      data-id={j.dbId ?? j.id}
      role={url ? "button" : undefined}
      tabIndex={url ? 0 : undefined}
      aria-label={url ? "Open" : undefined}
      onClick={url ? onOpen : undefined}
      onKeyDown={(e) => {
        if (url && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen();
        }
      }}
      onMouseEnter={url ? play : undefined}
      onMouseLeave={url ? stop : undefined}
    >
      {url && <canvas ref={canvasRef} className="st-vstill" aria-hidden />}
      {url && granted && !still && (
        <video
          key="first-frame"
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
      {active && (
        <>
          <span className="st-shimmer" />
          <span className="st-vstate">
            {activeWord(j)}
            <b>{fmtElapsed(now - j.startedAt)}</b>
          </span>
        </>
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
      {len > 0 && !failed && (
        <span className="st-badge num" style={{ left: 8, top: 8 }}>
          ▶ {fmtClock(len)}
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
  const shown = videosOf(s.jobs).filter((j) => matchesVideoFilter(j, s.videoFilter, characters));
  const anyActive = shown.some(isActive);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [anyActive]);

  return (
    <div className="st-body bar">
      {shown.length === 0 ? (
        <div className="st-vempty">
          <b>{s.videoFilter.kind === "all" ? "No videos yet" : "Nothing here"}</b>
          <span>
            {s.videoFilter.kind === "all"
              ? "Add a clip and a character below, then Generate."
              : "Switch the filter to All to see the rest."}
          </span>
        </div>
      ) : (
        <div className="st-vgrid">
          {shown.map((j) => (
            <VideoTile
              key={j.id}
              j={j}
              now={now}
              characters={characters}
              onOpen={() => s.setLightboxId(j.id)}
              onDismiss={() => s.dismissCard(j.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
