"use client";

// Studio › Image's gallery card (2026-09-29 — design/…/handoff-image/IMAGE.md §3 "Ticks", the
// prototype "Image Pending.dc.html" variant h). One swap row (or its optimistic card) in the Studio
// gallery beside the videos, in the same 9:16 box on #161412:
//   working — the quiet tint in the canvas photo's colours (GenTint, the video card's 5a recipe;
//     the palette read at the Generate click, else — a reload mid-run — read now off
//     params.swap.canvasUrl) and 40 ticks along the bottom (TicksRow), driven by
//     tickState(swapProgressOf(j)): queued = all dim, breathing · warming up = a slow sweep ·
//     writing prompt = a fast sweep · sampling = tick j lights at step (j+1)·steps/40 · decoding /
//     grading / saving = all lit, breathing. No stage words: the stage, the step and the time left
//     are the `title` (swapTooltip — "sampling 2/3 · step 41/80 · ≈ 0:58 left", recomputed on
//     hover). The character chip sits 12 px up, the ticks under it. No "keep this tab open": a swap
//     finishes on the server once the row exists.
//   done — the graded image (a 400 px preview; the original is the 16-bit PNG): over 0.9 s it
//     comes into focus (blur 10 → 0) as the ticks and the tint fade out. A single image carries a
//     no chip at all (Daniel, 2026-09-29 evening: no picture icon), only the 7 px green
//     "new" dot in it until the first hover. Hover: ↓ Download only — the video tile's one button,
//     same place (Daniel, 2026-09-29: Reuse as canvas lives in the lightbox rail). A click opens the
//     lightbox; the card drags as its original (drop it on the canvas card).
//   done, a batch (×n, n > 1 — grid-groups 2026-09-29, design/handoff-image 3/GALLERY-BATCH.md,
//     "Studio Batch Card.dc.html" turn 6): the n pictures in output order as ONE joined group — no
//     "1/n", no bars, no counts. Each picture keeps the normal card height; the group spans exactly
//     n grid columns (a `span k` grid item), the pictures 3 px apart and widened to fill it (the
//     inner grid's 1fr tracks = (n·col + (n−1)·gap − (n−1)·3) / n); the outside corners are the
//     normal tile radius, the corners where two pictures touch 4 px. ONE name chip, on picture 1.
//     The gallery flows the grid strictly newest first: a batch may break at a row's end and carry on
//     at the next row's start (`pieces`, VideoGallery batchPieces) — each piece is its own group with
//     the outside corners on the broken side too; the chip stays on picture 1 only. Hover a picture:
//     it scales 1.03 (0.35 s) inside its frame, ↓ downloads THAT picture; a click opens the lightbox
//     on it ("<id>#k"). A batch that finished here: each picture comes into focus (the reveal), the
//     lone "new" dot on picture 1 until the group is first hovered.
//   a batch while it works (uniform, 2026-09-29 — Daniel: "A pending batch is the same joined group as a
//     finished one. Each picture is its own ticks card, and all of them move together through the stages.
//     When the batch is done, they fade in one after another, 120 ms apart. The name chip is only on the
//     first picture."): from the moment the card exists (the optimistic card — params.swap.batch — then
//     the row pending / processing) a ×n row is the same n-card group (batchCount, the same pieces), each
//     card the working card above — the tint (its own drift: seed "<id>:k") and the 40 ticks of the ONE
//     row progress, so they move together; the tooltip on every card. Done: the group waits until every
//     picture has loaded, then picture k comes into focus k × 120 ms after the first (its tint and ticks
//     leave with it — `--stagger` on the card; none under reduced motion). Failed: the red overlay on
//     picture 1 ("failed at <stage>", the reason, Retry, ✕ for an unsent card); the others plain dark
//     tiles, the ticks frozen where they stopped (cards seen working only).
//   failed — the red overlay: "failed at <stage>" (swapFailedAt), the reason verbatim, Retry (the
//     same inputs, written prompt and seed — useStudio().retrySwap); ✕ drops a card that never
//     reached the server. No "nothing charged" (GPU time may have been billed).
// Rows already finished when the page loaded render plain (no tint, no ticks, no reveal) — the
// video card's rule.
// bulk-k (2026-09-29): the Bulk › Photos monitor's rows reuse the pieces — TicksRow, swapTintStage,
// BatchPic (a group's picture; `download` off on its small tiles) — fed a Job made from the batch's
// generation row (bulk/swapRowView.ts); nothing here changed for the Studio.
// cap3-history (2026-09-29): batchCount and the pieces' markup (GroupPieces) moved to BatchGroup.tsx,
// unchanged, so History and the character page draw the same group; the Studio's DOM is the same.
// A failed card whose reason says the run went past the worker's 900 s gets "try a smaller batch" under
// it (swapFailHint).

import { useEffect, useState, type CSSProperties } from "react";
import GenTint from "@/components/studio/GenTint";
import { GroupPieces, batchCount } from "@/components/studio/BatchGroup";
import { NEUTRAL_PALETTE, imagePalette, type TintStage } from "@/components/studio/cardTint";
import {
  isActive,
  isUnsent,
  paletteOf,
  subjectsLabel,
  subjectsOf,
  swapFailHint,
  swapFailedAt,
  swapOf,
  swapProgressOf,
  swapTooltip,
  tickState,
  type TickMode,
} from "@/components/studio/studioJobs";
import { TileFail } from "@/components/ui/unified";
import { downloadUrl } from "@/lib/download";
import type { Job } from "@/lib/jobs";
import type { CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";

export const TICKS = 40;

/** A tick's opacity when nothing moves (the first paint, and prefers-reduced-motion): the
 *  prototype's frozen frames — dim .18, the slow sweep's light at 35 % of the row, the fast one's
 *  at 70 %, the steps lit .9 / unlit .14, the finish at .75. Moving, the CSS animations win. */
export function tickOpacity(mode: TickMode, j: number, n: number, lit: number): number {
  const sweep = (at: number) => 0.14 + 0.72 * Math.max(0, 1 - Math.abs(j / n - at) * 7);
  switch (mode) {
    case "dim":
      return 0.18;
    case "sweep-slow":
      return sweep(0.35);
    case "sweep-fast":
      return sweep(0.7);
    case "steps":
      return j < lit ? 0.9 : 0.14;
    case "all-breathing":
      return 0.75;
    default: // done
      return 0.9;
  }
}

/** The 40 ticks (IMAGE.md §3): 5 px from the sides, 3 px from the bottom, 5 px tall, gap 1.5,
 *  radius 1, white. The mode is a class (stone.css .st-ticks: the breathing, the sweeps — each
 *  tick's sweep is one keyframe track offset by its place in the row, `--x`); `done` fades the
 *  row out over 0.9 s, then `onGone`. `frozen` = no motion, the frame as it stood (a failed batch's
 *  other cards). */
export function TicksRow({ mode, lit, n = TICKS, onGone, frozen }: { mode: TickMode; lit: number; n?: number; onGone?: () => void; frozen?: boolean }) {
  return (
    <span
      className={`st-ticks ${mode}${frozen ? " frozen" : ""}`}
      aria-hidden
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && mode === "done") onGone?.();
      }}
    >
      {Array.from({ length: n }, (_, j) => (
        <i key={j} style={{ "--x": (j / n).toFixed(4), opacity: tickOpacity(mode, j, n, lit) } as CSSProperties} />
      ))}
    </span>
  );
}

/** The tint's stage (cardTint's table) for a swap card: writing prompt = 0 (Gemini, like the
 *  video's enhancing), warming up = 1, queued = 2 (calm), sampling · finishing = 3 (widest), a done
 *  row whose image is not drawn yet = 4. A card not yet heard with no prompt to write (Retry) = 1. */
export function swapTintStage(j: Job): TintStage {
  if (j.status === "done") return 4;
  const m = tickState(swapProgressOf(j), TICKS).mode;
  if (m === "sweep-fast") return 0;
  if (m === "sweep-slow") return 1;
  if (m === "dim") return j.status === "submitting" ? 1 : 2;
  return 3;
}

/** The card's 4 tint colours: read at the Generate click (the card carries them), else — a row
 *  heard without them — read now off its canvas, else the neutral stone tones. */
function useSwapPalette(j: Job, want: boolean): readonly string[] {
  const own = paletteOf(j);
  const src = !own && want ? (swapOf(j)?.canvasUrl ?? "") : "";
  const [read, setRead] = useState<{ src: string; palette: string[] | null }>({ src: "", palette: null });
  useEffect(() => {
    if (!src) return;
    let alive = true;
    void imagePalette(src).then((palette) => {
      if (alive) setRead({ src, palette });
    });
    return () => {
      alive = false;
    };
  }, [src]);
  return own ?? ((read.src === src && read.palette) || NEUTRAL_PALETTE);
}

/** The ↓ glyph (also the video tile's hover Download). */
export function DownloadGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
    </svg>
  );
}

/** How many cards a swap row shows as ONE joined group (BatchGroup.tsx — re-exported here, where it
 *  was first defined). */
export { batchCount };

/** The ↓ Download of one picture (the untouched original). */
function DownloadButton({ url }: { url: string }) {
  return (
    <span className="st-sacts">
      <a
        href={url}
        download
        title="Download the original · PNG 16-bit"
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
  );
}

/** The character chip (16 px face + name), bottom-left. */
function WhoChip({ label, face }: { label: string; face: string }) {
  if (!label) return null;
  return (
    <span className="st-vwho" title={label}>
      {face ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbUrl(face, 64)} alt="" onError={thumbFallback} />
      ) : (
        <i />
      )}
      <span className="nm">{label}</span>
    </span>
  );
}

/** One picture of a batch group (see the header): output `index` (0-based) of `count`. Exported for the
 *  Bulk › Photos monitor's rows (bulk-k), which pass `download={false}` on their small tiles. */
export function BatchPic({
  url,
  index,
  count,
  col,
  edgeL,
  edgeR,
  live,
  isNew,
  phone,
  who,
  onOpen,
  onSeen,
  download = true,
}: {
  url: string;
  index: number;
  count: number;
  /** its track in the piece (1-based — placed explicitly: the row sizer spans the whole piece) */
  col: number;
  /** the piece's outside corners fall on this picture's left / right side */
  edgeL: boolean;
  edgeR: boolean;
  live: boolean;
  /** picture 1 of a batch that finished here, not hovered yet: the lone "new" dot */
  isNew: boolean;
  phone: boolean;
  /** the name chip — picture 1 of the batch only */
  who: { label: string; face: string } | null;
  onOpen: () => void;
  onSeen: () => void;
  /** the hover ↓ (default on; the Studio always shows it off the phone) */
  download?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div
      className={`st-vtile st-gpic done${edgeL ? " l" : ""}${edgeR ? " r" : ""}${live ? " live" : ""}`}
      style={{ gridColumn: col }}
      role="button"
      tabIndex={0}
      aria-label={`Open image ${index + 1} of ${count}`}
      draggable={!phone}
      onDragStart={(e) => e.dataTransfer.setData("text/uri-list", url)} // the original, never the preview
      onClick={() => {
        onSeen();
        onOpen();
      }}
      onKeyDown={(e) => {
        // Enter / Space on the ↓ belong to it
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen();
        }
      }}
      onMouseEnter={phone ? undefined : onSeen}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={live && loaded ? "reveal" : undefined}
        src={thumbUrl(url, 400)}
        alt=""
        draggable={false}
        loading={live ? undefined : "lazy"}
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={(e) => {
          // a failed preview falls back to the original once; the original failing ends the wait
          if (/\/cdn-cgi\/image\//.test(e.currentTarget.src)) thumbFallback(e);
          else setLoaded(true);
        }}
      />
      {isNew && <i className="st-vnew solo" aria-hidden />}
      {!phone && download && <DownloadButton url={url} />}
      {who && <WhoChip label={who.label} face={who.face} />}
    </div>
  );
}

/** One card of a Studio batch group (see the header), any state: working (the tint, the ticks), done
 *  (the picture; while `live`, hidden until the group reveals, then in focus `--stagger` after picture
 *  1), failed (picture 1 red with Retry; the others plain, the ticks frozen). */
function GroupCard({
  index,
  count,
  col,
  edgeL,
  edgeR,
  url,
  live,
  revealing,
  palette,
  tintStage,
  tintSeed,
  failed,
  ticks,
  title,
  isNew,
  phone,
  who,
  fail,
  onOpen,
  onEnter,
  onLoaded,
}: {
  index: number;
  count: number;
  col: number;
  edgeL: boolean;
  edgeR: boolean;
  /** the graded picture (done) */
  url?: string;
  live: boolean;
  /** every picture of the group has loaded: in focus now (after this card's stagger) */
  revealing: boolean;
  palette: readonly string[];
  tintStage: TintStage;
  tintSeed: string;
  failed: boolean;
  ticks: { mode: TickMode; lit: number; frozen?: boolean } | null;
  title?: string;
  isNew: boolean;
  phone: boolean;
  who: { label: string; face: string } | null;
  /** picture 1 of a failed batch: the red overlay's words, Retry and (unsent) the ✕ */
  fail: { word: string; reason: string; hint?: string; onRetry: () => void; onDismiss?: () => void } | null;
  onOpen: () => void;
  onEnter: () => void;
  onLoaded: () => void;
}) {
  const [tintGone, setTintGone] = useState(false);
  const [ticksGone, setTicksGone] = useState(false);
  // the red tint on picture 1 only; the working / finishing tint on every card seen working
  const showTint = !tintGone && (failed ? !!fail : live && !!ticks);
  return (
    <div
      className={`st-vtile st-stile st-gpic${url ? " done" : ""}${edgeL ? " l" : ""}${edgeR ? " r" : ""}${live ? " live" : ""}`}
      style={{ gridColumn: col, "--stagger": `${index * 120}ms` } as CSSProperties}
      role={url ? "button" : undefined}
      tabIndex={url ? 0 : undefined}
      aria-label={url ? `Open image ${index + 1} of ${count}` : undefined}
      title={title}
      draggable={!!url && !phone}
      onDragStart={(e) => {
        if (url) e.dataTransfer.setData("text/uri-list", url); // the original, never the preview
      }}
      onClick={url ? onOpen : undefined}
      onKeyDown={(e) => {
        // Enter / Space on the ↓ belong to it
        if (url && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen();
        }
      }}
      onMouseEnter={phone ? undefined : onEnter}
    >
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={live && revealing ? "reveal" : undefined}
          src={thumbUrl(url, 400)}
          alt=""
          draggable={false}
          loading={live ? undefined : "lazy"}
          decoding="async"
          onLoad={onLoaded}
          onError={(e) => {
            // a failed preview falls back to the original once; the original failing ends the wait
            if (/\/cdn-cgi\/image\//.test(e.currentTarget.src)) thumbFallback(e);
            else onLoaded();
          }}
        />
      )}
      {showTint && (
        <GenTint palette={palette} stage={tintStage} failed={failed} leaving={revealing} seed={tintSeed} onGone={() => setTintGone(true)} />
      )}
      {ticks && !ticksGone && <TicksRow mode={ticks.mode} lit={ticks.lit} frozen={ticks.frozen} onGone={() => setTicksGone(true)} />}
      {fail && <TileFail word={fail.word} reason={fail.reason} hint={fail.hint} onRetry={fail.onRetry} />}
      {fail?.onDismiss && (
        <button
          type="button"
          className="st-x"
          title="Dismiss"
          aria-label="Dismiss"
          onClick={(e) => {
            e.stopPropagation();
            fail.onDismiss?.();
          }}
        >
          ✕
        </button>
      )}
      {isNew && <i className="st-vnew solo" aria-hidden />}
      {url && !phone && <DownloadButton url={url} />}
      {who && <WhoChip label={who.label} face={who.face} />}
    </div>
  );
}

export default function SwapTile({
  j,
  characters,
  pieces,
  onOpen,
  onDismiss,
  onRetry,
}: {
  j: Job;
  characters: readonly CharacterWithAssets[];
  /** a done batch: its pieces in the gallery's row flow, in order (sizes summing to n — [n] when it
   *  fits the row it starts in); absent = [n] */
  pieces?: readonly number[];
  /** open the lightbox on image `index` (0-based) */
  onOpen: (index: number) => void;
  onDismiss: () => void;
  /** Retry a failed card → true when a new card went out */
  onRetry: () => boolean;
}) {
  const phone = useIsPhone();
  const images = j.status === "done" ? (j.images ?? []) : [];
  const batch = batchCount(j);
  const url = images[0];
  const subjects = subjectsOf(j, characters);
  const label = subjectsLabel(subjects);
  const firstFace = subjects[0]?.face ?? "";
  const failed = j.status === "error";
  const active = isActive(j);
  // `live`: this tile saw the job working during this session — the tint, the ticks, the reveal
  // and the "new" dot are for these only; a row already done at load renders plain. The state
  // lives here, so a card that turns into a batch group keeps it.
  const [live, setLive] = useState(active);
  if (active && !live) setLive(true);
  const [loaded, setLoaded] = useState(false);
  const [tintGone, setTintGone] = useState(false);
  const [ticksGone, setTicksGone] = useState(false);
  const [hovered, setHovered] = useState(false);
  // the tooltip's clock: read again whenever the pointer comes in (the ETA moves while nothing
  // else re-renders the card, e.g. while queued)
  const [now, setNow] = useState(() => Date.now());
  const isNew = live && !!url && !hovered;
  const palette = useSwapPalette(j, live);
  // a group: the pictures loaded so far (bit k) — the reveal waits for all of them, then staggers
  const [loadedMask, setLoadedMask] = useState(0);

  if (batch) {
    // the joined group(s) — the pieces' sizes come from the gallery's row flow (GroupPieces)
    const done = j.status === "done" && images.length === batch;
    const revealing = live && done && images.every((_, k) => ((loadedMask >> k) & 1) === 1);
    // ONE progress for every card: the worker's while it runs; a finished row whose pictures are not all
    // drawn yet "all lit, breathing", then they fade out with each card's reveal; failed = frozen
    const progress = tickState(swapProgressOf(j), TICKS);
    const ticks: { mode: TickMode; lit: number; frozen?: boolean } | null = active
      ? progress
      : live && j.status === "done"
        ? { lit: TICKS, mode: revealing ? "done" : "all-breathing" }
        : live && failed
          ? { ...progress, frozen: true }
          : null;
    const title = active ? swapTooltip(j, now) || undefined : undefined;
    const stage = swapTintStage(j);
    const failedAt = swapFailedAt(j);
    return (
      <GroupPieces
        id={j.dbId ?? j.id}
        count={batch}
        pieces={pieces}
        cell={(k, at) => (
          <GroupCard
            index={k}
            count={batch}
            col={at.col}
            edgeL={at.edgeL}
            edgeR={at.edgeR}
            url={done ? images[k] : undefined}
            live={live}
            revealing={revealing}
            palette={palette}
            tintStage={stage}
            tintSeed={`${j.id}:${k}`}
            failed={failed}
            // picture 1 carries the red overlay (no ticks under it); the others the frozen ticks
            ticks={failed && k === 0 ? null : ticks}
            title={title}
            isNew={isNew && k === 0}
            phone={phone}
            who={k === 0 ? { label, face: firstFace } : null}
            fail={
              failed && k === 0
                ? {
                    word: failedAt ? `failed at ${failedAt}` : "failed",
                    reason: j.error || "the images could not be made",
                    hint: swapFailHint(j.error),
                    onRetry: () => {
                      // a card that never reached the server is replaced by its retry
                      if (onRetry() && isUnsent(j)) onDismiss();
                    },
                    onDismiss: isUnsent(j) ? onDismiss : undefined,
                  }
                : null
            }
            onOpen={() => {
              setHovered(true);
              onOpen(k);
            }}
            onEnter={() => {
              setNow(Date.now());
              if (url) setHovered(true);
            }}
            onLoaded={() => setLoadedMask((m) => m | (1 << k))}
          />
        )}
      />
    );
  }

  const revealing = live && !!url && loaded;
  const showTint = !tintGone && (failed || (live && (active || j.status === "done")));
  // the ticks: the worker's progress while it runs; a finished row whose image is not drawn yet
  // stays "all lit, breathing"; then they fade out with the reveal
  const ticks = active
    ? tickState(swapProgressOf(j), TICKS)
    : live && j.status === "done"
      ? { lit: TICKS, mode: (loaded ? "done" : "all-breathing") as TickMode }
      : null;
  const open = () => {
    setHovered(true);
    onOpen(0);
  };
  return (
    <div
      className={`st-tile st-vtile st-stile${url ? " done" : ""}${live ? " live" : ""}`}
      data-id={j.dbId ?? j.id}
      role={url ? "button" : undefined}
      tabIndex={url ? 0 : undefined}
      aria-label={url ? "Open" : undefined}
      title={active ? swapTooltip(j, now) || undefined : undefined}
      draggable={!!url && !phone}
      onDragStart={(e) => {
        if (url) e.dataTransfer.setData("text/uri-list", url); // the original, never the preview
      }}
      onClick={url ? open : undefined}
      onKeyDown={(e) => {
        // Enter / Space on the ↓ belong to it
        if (url && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen(0);
        }
      }}
      onMouseEnter={
        phone
          ? undefined
          : () => {
              setNow(Date.now());
              if (url) setHovered(true);
            }
      }
    >
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={`st-sstill${revealing ? " reveal" : ""}`}
          src={thumbUrl(url, 400)}
          alt=""
          draggable={false}
          loading={live ? undefined : "lazy"}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={(e) => {
            // a failed preview falls back to the original once; the original failing ends the wait
            if (/\/cdn-cgi\/image\//.test(e.currentTarget.src)) thumbFallback(e);
            else setLoaded(true);
          }}
        />
      )}
      {showTint && (
        <GenTint
          palette={palette}
          stage={swapTintStage(j)}
          failed={failed}
          leaving={revealing}
          seed={j.id}
          onGone={() => setTintGone(true)}
        />
      )}
      {ticks && !failed && !ticksGone && <TicksRow mode={ticks.mode} lit={ticks.lit} onGone={() => setTicksGone(true)} />}
      {failed && (
        <TileFail
          word={swapFailedAt(j) ? `failed at ${swapFailedAt(j)}` : "failed"}
          reason={j.error || "the image could not be made"}
          hint={swapFailHint(j.error)}
          onRetry={() => {
            // a card that never reached the server is replaced by its retry
            if (onRetry() && isUnsent(j)) onDismiss();
          }}
        />
      )}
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
      {url && isNew && <i className="st-vnew solo" />}
      {url && !phone && <DownloadButton url={url} />}
      <WhoChip label={label} face={firstFace} />
    </div>
  );
}
