"use client";

// A carousel in a 9:16 grid (design/handoff-image 4/CAROUSEL.md "Gallery tile", GALLERY-BATCH.md): its slides — one
// generations row each — as ONE joined group, exactly the Image batch's look (BatchGroup GroupPieces: 3 px joins,
// 4 px inner corners, the grid's outside corners, one name chip on slide 1, flowing across rows). The original is
// not in the gallery (lightbox + zip only). Slides by idx, each its own tile (SlideTile):
//   reading the photo · queued · generating — the Wan / Image card's quiet tint (GenTint, CARD.md §2 "5a", 2026-10-05
//     — Daniel: "just do the same thing as we have for wan"): the palette read off the ORIGINAL photo (imagePalette —
//     at the Generate click on the cards, else read now; ONE read per carousel, shared by its slides; the neutral
//     stone tones meanwhile), its stage off the slide (slideTintStage: reading = the Image card's "writing prompt"
//     0 · queued 2 · generating 3), its own drift ("<carouselId>:<idx>"), the shared rAF loop (cardTint onFrame);
//     no ticks, no words, no clock — the state is the tooltip ("reading the photo", "queued",
//     "generating · moment 1 · 1:12").
//   done — the slide (cover) comes into focus out of the tint (the swap group's st-sreveal, 0.9 s, while the tint
//     leaves) — slides finish out of order, each on its own; tooltip "done · moment 1". Hover: the picture scales
//     1.03 (0.35 s), ↓ downloads that slide.
//   declined — the dark overlay: "Declined", "The image provider won't edit this one. Retrying usually clears it.",
//     ↺ Retry (the server already retried it once on its own).
//   failed — the --bad overlay as Image's: "Failed", the reason verbatim (the reading's failure on every slide:
//     "Couldn't read the photo · nothing sent"), ↺ Retry — "↺ Make again" on a slide that never got its prompt (the
//     server can't resend it); ✕ on a group that never reached the server.
//   declined / failed — the tint frozen and gone toward --bad (GenTint `failed`; it has no frozen-only mode, so a
//     declined slide's is the same — the overlay's words tell them apart).
// The green "new" dot on slide 1 once a group that worked here is all settled, until it is hovered.
// Rows already finished when the page loaded render plain (no tint, no reveal) — the video card's rule; a slide
// failed / declined before the load gets its overlay over the neutral tones (GenCard's rule).
// Used by the Studio gallery (VideoGallery), History › Videos and the character page (their own tile classes and
// clicks — SlideTile's `box`, `onClick`, `children`).

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { GroupPieces } from "@/components/studio/BatchGroup";
import GenTint from "@/components/studio/GenTint";
import { NEUTRAL_PALETTE, imagePalette, type TintStage } from "@/components/studio/cardTint";
import { DECLINED_COPY } from "@/lib/carousel/types";
import { downloadUrl } from "@/lib/download";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { Job } from "@/lib/jobs";
import { isUnsent, paletteOf } from "@/components/studio/studioJobs";
import {
  carouselOf,
  slideFailReason,
  slideLabelOf,
  slideStateOf,
  slideTooltip,
  type CarouselGroup,
  type SlideState,
} from "@/components/carousel/carouselJobs";

/** A finished slide whose picture never reports in comes into focus anyway after this long (GenCard's rule). */
const REVEAL_WAIT_MS = 10_000;

/** The slide's tint stage (cardTint's table): reading the photo = the Image card's "writing prompt" (0, the fast calm
 *  sweep — swapTintStage), queued 2, generating 3; done / declined / failed = 4 (GenCard's for a settled row). */
export function slideTintStage(state: SlideState): TintStage {
  if (state === "reading") return 0;
  if (state === "queued") return 2;
  if (state === "generating") return 3;
  return 4;
}

/** A carousel's tint colours, ONE read for all its slides: the cards' own (read at the Generate click — useCarousel),
 *  else read off the original photo the first time `want` (a slide seen working), the neutral stone tones meanwhile
 *  and when unreadable (SwapTile's useSwapPalette). */
export function useCarouselPalette(slides: readonly Job[], photoUrl: string, want: boolean): readonly string[] {
  const own = slides.map(paletteOf).find(Boolean);
  const src = !own && want ? photoUrl : "";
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

function Glyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
    </svg>
  );
}

/** The character chip (16 px face + name), bottom-left — slide 1 only. */
export function SlideWho({ label, face }: { label: string; face: string }) {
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

/** One slide in a group piece, any state (see the header). */
export function SlideTile({
  j,
  index,
  count,
  col,
  edgeL,
  edgeR,
  box = "st-vtile",
  photoUrl,
  palette: groupPalette,
  who,
  isNew,
  download = true,
  phone,
  onOpen,
  onClick,
  onDoubleClick,
  onSeen,
  onRetry,
  retryLabel = "↺ Retry",
  onDismiss,
  children,
}: {
  j: Job;
  index: number;
  count: number;
  /** its track in the piece (1-based) and whether the piece's outside corners fall on its sides */
  col: number;
  edgeL: boolean;
  edgeR: boolean;
  /** the page's own tile classes ("st-vtile" in the Studio, "st-htile" in History, "st-tile st-cp-vid") */
  box?: string;
  /** the original photo (the pending tint's colours, when the group gives no `palette`) */
  photoUrl: string;
  /** the group's tint colours (CarouselGroupTile: one read for all its slides); absent = read here off `photoUrl`
   *  (imagePalette keeps one read per photo) */
  palette?: readonly string[];
  /** the name chip — slide 1 only */
  who: { label: string; face: string } | null;
  /** the lone green "new" dot (slide 1 of a group that finished here, not hovered yet) */
  isNew?: boolean;
  /** the hover ↓ (the Studio; off the phone) */
  download?: boolean;
  phone?: boolean;
  /** a click on a done slide (the Studio: the lightbox on it) — `onClick` wins when given */
  onOpen?: () => void;
  /** the page's own click (History: select / pick), any state */
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
  onDoubleClick?: () => void;
  /** the pointer came in (the group's "new" dot goes) */
  onSeen?: () => void;
  /** ↺ Retry on a declined / failed slide (absent = no Retry: History) */
  onRetry?: () => void;
  /** the button's words ("↺ Make again" on a slide that never got its prompt) */
  retryLabel?: string;
  /** ✕ on a slide that never reached the server */
  onDismiss?: () => void;
  /** the page's chips (History's cost badge, pick disc) */
  children?: ReactNode;
}) {
  const state = slideStateOf(j);
  const active = state === "reading" || state === "queued" || state === "generating";
  const url = state === "done" ? j.images?.[0] : undefined;
  const settledBad = state === "declined" || state === "failed";
  // `live`: this tile saw its slide working during this session — the tint, the reveal; a slide done at load
  // renders plain
  const [live, setLive] = useState(active);
  if (active && !live) setLive(true);
  const [loaded, setLoaded] = useState(false);
  const [tintGone, setTintGone] = useState(false);
  // the tooltip's clock: read again when the pointer comes in
  const [now, setNow] = useState(() => Date.now());
  const ownPalette = useCarouselPalette([j], groupPalette ? "" : photoUrl, live);
  const palette = groupPalette ?? ownPalette;
  const revealing = live && state === "done" && (!url || loaded);
  const showTint = !tintGone && (settledBad || (live && (active || state === "done")));
  const c = carouselOf(j);

  // the safety net: a finished slide's picture that never reports in still comes into focus
  useEffect(() => {
    if (!live || !url || loaded) return;
    const t = setTimeout(() => setLoaded(true), REVEAL_WAIT_MS);
    return () => clearTimeout(t);
  }, [live, url, loaded]);

  const label = slideLabelOf(c);
  const open = url ? (onClick ? undefined : onOpen) : undefined;
  const clickable = !!onClick || !!open;
  return (
    <div
      className={[box, "st-gpic cr-slide", url && "done", edgeL && "l", edgeR && "r", live && "live", `s-${state}`].filter(Boolean).join(" ")}
      style={{ gridColumn: col }}
      data-id={j.dbId ?? j.id}
      data-state={state}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={`${label} · slide ${index + 1} of ${count}`}
      title={slideTooltip(j, now)}
      draggable={!!url && !phone}
      onDragStart={(e) => {
        if (url) e.dataTransfer.setData("text/uri-list", url); // the original, never the preview
      }}
      onClick={(e) => {
        onSeen?.();
        if (onClick) onClick(e);
        else open?.();
      }}
      onDoubleClick={onDoubleClick}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        if (onDoubleClick && url) onDoubleClick();
        else open?.();
      }}
      onMouseEnter={
        phone
          ? undefined
          : () => {
              setNow(Date.now());
              onSeen?.();
            }
      }
    >
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={revealing ? "reveal" : undefined}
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
          stage={slideTintStage(state)}
          failed={settledBad}
          leaving={revealing}
          seed={`${c?.id ?? j.id}:${c?.idx ?? index + 1}`}
          onGone={() => setTintGone(true)}
        />
      )}
      {state === "declined" && (
        <span className="cr-over declined">
          <b>Declined</b>
          <span>{DECLINED_COPY}</span>
          {onRetry && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRetry();
              }}
            >
              {retryLabel}
            </button>
          )}
        </span>
      )}
      {state === "failed" && (
        <span className="cr-over failed">
          <b>Failed</b>
          <span className="why">{slideFailReason(j.error)}</span>
          {onRetry && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRetry();
              }}
            >
              {retryLabel}
            </button>
          )}
        </span>
      )}
      {onDismiss && (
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
      {isNew && <i className="st-vnew solo" aria-hidden />}
      {url && download && !phone && (
        <span className="st-sacts">
          <a
            href={url}
            download
            title="Download this slide · the original file"
            aria-label="Download this slide"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void downloadUrl(url);
            }}
          >
            <Glyph />
          </a>
        </span>
      )}
      {who && <SlideWho label={who.label} face={who.face} />}
      {children}
    </div>
  );
}

/** The Studio's carousel group (see the header): its slides by idx in the gallery's row flow (`pieces`). */
export function CarouselGroupTile({
  group,
  pieces,
  who,
  phone,
  onOpen,
  onRetry,
  onDismiss,
}: {
  group: CarouselGroup<Job>;
  pieces?: readonly number[];
  who: { label: string; face: string };
  phone: boolean;
  /** open the lightbox on slide k (0-based in the group's order) */
  onOpen: (k: number) => void;
  onRetry: (j: Job) => void;
  /** ✕ on a group that never reached the server (every slide unsent) */
  onDismiss?: () => void;
}) {
  const slides = group.slides;
  const c = carouselOf(group.lead);
  const photoUrl = c?.photoUrl ?? "";
  const states = slides.map(slideStateOf);
  const working = states.some((st) => st === "reading" || st === "queued" || st === "generating");
  // the group's "new" dot: it worked here, it is all settled with at least one slide done, not hovered yet
  const [sawWork, setSawWork] = useState(working);
  if (working && !sawWork) setSawWork(true);
  // the tint's colours: ONE read of the original for every slide (the cards' own when the Studio read them at Generate)
  const palette = useCarouselPalette(slides, photoUrl, sawWork);
  const [seen, setSeen] = useState(false);
  const isNew = sawWork && !working && states.includes("done") && !seen;
  return (
    <GroupPieces
      id={group.lead.dbId ?? group.lead.id}
      count={slides.length}
      pieces={pieces}
      className="cr-group"
      cell={(k, at) => {
        const j = slides[k];
        return (
          <SlideTile
            j={j}
            index={k}
            count={slides.length}
            col={at.col}
            edgeL={at.edgeL}
            edgeR={at.edgeR}
            photoUrl={photoUrl}
            palette={palette}
            who={k === 0 ? who : null}
            isNew={isNew && k === 0}
            phone={phone}
            onOpen={() => onOpen(k)}
            onSeen={() => setSeen(true)}
            onRetry={() => onRetry(j)}
            // a slide that never got its prompt (the reading failed): the server can't resend it — Make again
            retryLabel={j.status === "error" && !carouselOf(j)?.sentence && !isUnsent(j) ? "↺ Make again" : undefined}
            onDismiss={k === 0 ? onDismiss : undefined}
          />
        );
      }}
    />
  );
}
