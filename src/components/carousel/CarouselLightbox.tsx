"use client";

// A carousel in THE lightbox (design/handoff-image 4/CAROUSEL.md "Lightbox", prototype "03 Lightbox";
// LIGHTBOX-BATCH.md "Behaviour"): the whole group is ONE lightbox item — ← → move between gallery cards as today —
// and the pick walks it, the original first (0 = the original, k = slide k in idx order; "n / N" with N = slides + 1).
// Shared by the Studio lightbox, History › Videos and the character page (each feeds MediaLightbox):
//   useCarouselStage — the pick of the open item ("<id>#k" opens on slide k — the gallery tile clicked; "<id>" = slide
//     1); 0–9 and ↑ ↓ change it until the lightbox moves to another item or closes; keys() / keysLine.
//   CarouselStage — [the stacked strip 96] 28 [the picture, 3:4] 28 [96 spacer]: the strip = the original (a 6 px
//     white dot) then the slides, 78×104 thumbs overlapping to 34 px, the picked one whole and ringed; a click picks.
//     The picture: the original file (never a thumb), cover at 3:4; a slide not done yet = the original blurred with
//     its state. "n / N" under it. Phone: the picture full width, the strip a flat row under it.
//   CarouselRail — who + date · "This slide" (its name, then the pose sentence) · "The photo" (thumb + shot type) ·
//     "Face" (the reference thumb + faceLine, or a dashed box + "no face reference — face hidden") · "Kept" (chips) ·
//     "Slides and poses · N" (folded; a row click jumps) · cost · file.
//   CarouselFoot — "↓ Download all · zip · N" (the original first, untouched files, 00-original.<ext>, 01-now_1.jpg …)
//     · "↓ This slide" · "↺ Retry slide" (a declined / failed slide with its prompt only — off on the original, while
//     in flight, on a done one and on a slide the reading never wrote: Make again is the way there) · "Make again".

import { useEffect, useState, type CSSProperties } from "react";
import { parseSwapLightboxId } from "@/components/studio/SwapCompare";
import { zipFiles } from "@/components/board/boardApi";
import { toast } from "@/components/ui/feedback";
import { DECLINED_COPY, faceLine } from "@/lib/carousel/types";
import { downloadUrl } from "@/lib/download";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import type { Job } from "@/lib/jobs";
import {
  carouselOf,
  carouselZipFiles,
  fmtSlidesUsd,
  slideFailReason,
  slideLabelOf,
  slideStateOf,
  type SlideState,
} from "@/components/carousel/carouselJobs";

/** One carousel as the lightbox reads it: the original photo and the slides (idx order). */
export type CarouselFrame = { photoUrl: string; slides: readonly Job[] };

export const frameOfSlides = (slides: readonly Job[]): CarouselFrame => ({ photoUrl: carouselOf(slides[0])?.photoUrl ?? "", slides });

/** The picked picture's file: the original (0), a done slide's image; "" = none yet. */
export function pickUrl(f: CarouselFrame, pick: number): string {
  if (pick <= 0) return f.photoUrl;
  const j = f.slides[pick - 1];
  return j && j.status === "done" ? (j.images?.[0] ?? "") : "";
}

/** The lightbox id of a group opened on slide k (1-based; "<id>" = slide 1) — the swap scheme (swapLightboxId). */
export const carouselLightboxId = (id: string, slide: number): string => (slide > 1 ? `${id}#${slide}` : id);

/** The pick of the open carousel (see the header). */
export function useCarouselStage(openId: string | null) {
  const want = parseSwapLightboxId(openId);
  const [seen, setSeen] = useState(openId);
  const [picked, setPicked] = useState<number | null>(null);
  if (seen !== openId) {
    setSeen(openId);
    setPicked(null);
  }
  /** the pick of item `id` (0 = the original, k = slide k), clamped to its N */
  const pickOf = (id: string, f: CarouselFrame): number => {
    const w = want?.id === id ? (picked ?? want.result) : 1;
    return Math.min(f.slides.length, Math.max(0, w));
  };
  /** 0–9 pick, ↑ ↓ walk the strip (clamped) → true when handled */
  const keys = (e: KeyboardEvent, f: CarouselFrame, pick: number): boolean => {
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    const n = f.slides.length;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      setPicked(Math.min(n, Math.max(0, pick + (e.key === "ArrowDown" ? 1 : -1))));
      return true;
    }
    if (/^[0-9]$/.test(e.key) && Number(e.key) <= n) {
      e.preventDefault();
      setPicked(Number(e.key));
      return true;
    }
    return false;
  };
  const keysLine = (f: CarouselFrame) => `↑ ↓ · 0–${Math.min(9, f.slides.length)} · esc`;
  return { pickOf, setPick: (k: number) => setPicked(k), keys, keysLine };
}

/** A picture's own size (its natural width × height) once loaded; null meanwhile. */
function useNaturalSize(url: string): { w: number; h: number } | null {
  const [got, setGot] = useState<{ url: string; w: number; h: number } | null>(null);
  useEffect(() => {
    if (!url || typeof Image === "undefined") return;
    let alive = true;
    const im = new Image();
    im.onload = () => {
      if (alive && im.naturalWidth) setGot({ url, w: im.naturalWidth, h: im.naturalHeight });
    };
    im.src = url;
    return () => {
      alive = false;
    };
  }, [url]);
  return got && got.url === url ? { w: got.w, h: got.h } : null;
}

const fileOf = (url: string) => decodeURIComponent(url.split("?")[0].split("/").pop() ?? "");
const stateWord: Record<SlideState, string> = {
  reading: "reading the photo",
  queued: "queued",
  generating: "generating",
  done: "",
  declined: "declined",
  failed: "failed",
};

/** The stage (see the header). */
export function CarouselStage({ frame, pick, onPick }: { frame: CarouselFrame; pick: number; onPick: (k: number) => void }) {
  const phone = useIsPhone();
  const n = frame.slides.length;
  const N = n + 1;
  const url = pickUrl(frame, pick);
  const j = pick > 0 ? frame.slides[pick - 1] : null;
  const state = j ? slideStateOf(j) : "done";
  // the overlap shrinks on a long carousel so the column stays inside the picture's height (≈ 620 px)
  const ov = Math.max(14, Math.min(34, Math.floor((600 - 184) / Math.max(1, n))));
  const cards = [
    { k: 0, src: frame.photoUrl, orig: true, st: "done" as SlideState },
    ...frame.slides.map((s, i) => ({ k: i + 1, src: s.status === "done" ? (s.images?.[0] ?? "") : "", orig: false, st: slideStateOf(s) })),
  ];
  const strip = (
    <div className="cr-lbstrip" role="group" aria-label="The original and the slides" style={{ "--ov": `${ov}px` } as CSSProperties}>
      {cards.map((c) => {
        const on = c.k === pick;
        return (
          <button
            key={c.k}
            type="button"
            className={`cr-lbcard${on ? " on" : ""}${c.k === cards.length - 1 ? " last" : ""}`}
            style={{ zIndex: on ? 50 : c.k + 1, "--i": c.k } as CSSProperties}
            aria-pressed={on}
            aria-label={c.orig ? "The original" : `Slide ${c.k}`}
            title={c.orig ? "The original · 0" : `${slideLabelOf(carouselOf(frame.slides[c.k - 1]))} · ${c.k}`}
            onClick={() => onPick(c.k)}
          >
            <span className="f">
              {c.src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl(c.src, 200)} alt="" onError={thumbFallback} draggable={false} decoding="async" />
              ) : (
                // a slide not done yet: the original, blurred
                // eslint-disable-next-line @next/next/no-img-element
                <img className="pend" src={thumbUrl(frame.photoUrl, 200)} alt="" onError={thumbFallback} draggable={false} />
              )}
              {c.orig && <i className="dot" aria-hidden />}
              {(c.st === "declined" || c.st === "failed") && <i className="bad" aria-hidden />}
            </span>
          </button>
        );
      })}
    </div>
  );
  const picture = (
    <div className="cr-lbcol">
      <div className={`cr-lbpic${url ? "" : " pend"}`}>
        {url ? (
          // the original file (the Download is this file); no decoding="async": the last picture stays up meanwhile
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={pick ? slideLabelOf(carouselOf(j)) : "The original"} draggable={false} />
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="blur" src={thumbUrl(frame.photoUrl, 400)} alt="" draggable={false} />
            <span className="w">
              {stateWord[state]}
              {state === "declined" && <small>{DECLINED_COPY}</small>}
              {state === "failed" && j && <small>{slideFailReason(j.error)}</small>}
            </span>
          </>
        )}
      </div>
      <span className="cr-lbpos num">
        {pick + 1} / {N}
      </span>
    </div>
  );
  if (phone) {
    return (
      <div className="cr-lbstage phone">
        {picture}
        {strip}
      </div>
    );
  }
  return (
    <div className="cr-lbstage">
      {strip}
      {picture}
      <span className="sp" aria-hidden />
    </div>
  );
}

/** The rail (see the header). `faceUrl` = the face reference's picture when the page knows it (the Studio's
 *  characters; else the character's avatar). */
export function CarouselRail({ frame, pick, onPick, who, faceUrl }: {
  frame: CarouselFrame;
  pick: number;
  onPick: (k: number) => void;
  who: { name: string; face: string };
  faceUrl: string;
}) {
  const [open, setOpen] = useState(false);
  const lead = frame.slides[0];
  const c = carouselOf(lead);
  // the reading's facts: the first slide that has them
  const read = frame.slides.map((s) => carouselOf(s)).find((x) => x && (x.shot || x.faceVisible));
  const keep = read?.keep?.length ? read.keep : (read?.analysis?.keep ?? []);
  const j = pick > 0 ? frame.slides[pick - 1] : null;
  const cj = carouselOf(j);
  const url = pickUrl(frame, pick);
  const size = useNaturalSize(url);
  const done = frame.slides.filter((s) => s.status === "done").length;
  const when = lead ? new Date(Math.min(...frame.slides.map((s) => s.startedAt))) : null;
  const date = when ? `${when.toLocaleDateString([], { day: "numeric", month: "short" })}, ${when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "";
  const fv = read?.faceVisible ?? null;
  return (
    <div className="cr-rail">
      <div className="cr-rwho">
        {who.face ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(who.face, 64)} alt="" onError={thumbFallback} />
        ) : (
          <i />
        )}
        <span>
          <b>{who.name || c?.characterName || "Carousel"}</b>
          <span>Carousel · {date}</span>
        </span>
      </div>
      <div className="cr-rslide">
        <span className="k">This slide</span>
        <b>{pick === 0 ? "The original" : slideLabelOf(cj)}</b>
        <span className="t">
          {pick === 0
            ? "Her photo, untouched. Every slide is built from it."
            : cj?.sentence || (j && slideStateOf(j) === "reading" ? "The pose is written when the photo is read." : "—")}
        </span>
      </div>
      <i className="cr-rline" aria-hidden />
      <div className="cr-rtwo">
        <div>
          <span className="k">The photo</span>
          <span className="v">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(frame.photoUrl, 200)} alt="" onError={thumbFallback} />
            <span>{read?.shot || "not read yet"}</span>
          </span>
        </div>
        <div>
          <span className="k">Face</span>
          <span className="v">
            {fv === "hidden" ? (
              <i className="dash" aria-hidden />
            ) : faceUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(faceUrl, 200)} alt="" onError={thumbFallback} />
            ) : (
              <i className="dash" aria-hidden />
            )}
            <span>{fv ? faceLine(fv) : "sent only when her face shows"}</span>
          </span>
        </div>
      </div>
      {keep.length > 0 && (
        <div className="cr-rkeep">
          <span className="k">Kept</span>
          <span className="chips">
            {keep.map((k) => (
              <span key={k}>{k}</span>
            ))}
          </span>
        </div>
      )}
      <div className="cr-rposes">
        <button type="button" className="hd" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          Slides and poses · {frame.slides.length} <i aria-hidden>{open ? "▴" : "▾"}</i>
        </button>
        {open && (
          <div className="rows">
            {frame.slides.map((s, i) => {
              const sc = carouselOf(s);
              return (
                <button key={s.id} type="button" className={pick === i + 1 ? "on" : undefined} onClick={() => onPick(i + 1)}>
                  <b>{slideLabelOf(sc)}</b>
                  <span>{sc?.sentence || stateWord[slideStateOf(s)] || "—"}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="cr-rcost">
        <span>
          {fmtSlidesUsd(done)} · {done} slide{done === 1 ? "" : "s"} on your Atlas key
        </span>
        <span className="num">
          {url ? (pick === 0 ? `original · ${fileOf(url)}` : fileOf(url)) : "—"}
          {size ? ` · ${size.w}×${size.h}` : ""}
        </span>
      </div>
    </div>
  );
}

/** The foot (see the header). `onRetry` absent = no Retry (History); `onMakeAgain` absent = no Make again. */
export function CarouselFoot({ frame, pick, zipName, onRetry, onMakeAgain }: {
  frame: CarouselFrame;
  pick: number;
  /** "elena-1a2b3c4d" → elena-1a2b3c4d-<date>.zip */
  zipName: string;
  onRetry?: (j: Job) => void;
  onMakeAgain?: () => void;
}) {
  const [zipping, setZipping] = useState(false);
  const files = carouselZipFiles(
    frame.photoUrl,
    frame.slides.map((s) => ({ url: s.status === "done" ? s.images?.[0] : undefined, c: carouselOf(s) })),
  );
  const url = pickUrl(frame, pick);
  const j = pick > 0 ? frame.slides[pick - 1] : null;
  const st = j ? slideStateOf(j) : null;
  // a slide that never got its prompt (the reading failed) can't be resent — Make again is the way
  const prompted = !!carouselOf(j)?.sentence;
  const canRetry = !!onRetry && !!j && prompted && (st === "declined" || st === "failed");
  const zipAll = async () => {
    if (zipping || !files.length) return;
    setZipping(true);
    try {
      const { skipped } = await zipFiles(files, zipName);
      if (skipped) toast({ title: "Zip incomplete", detail: `${skipped} of ${files.length} could not be fetched` });
    } catch (e) {
      toast({ title: "Zip failed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setZipping(false);
    }
  };
  return (
    <div className="cr-foot">
      <button type="button" className="cr-zip" disabled={zipping || !files.length} onClick={() => void zipAll()}>
        {zipping ? "Zipping…" : `↓ Download all · zip · ${files.length}`}
      </button>
      <div className="cr-acts">
        <button type="button" disabled={!url} onClick={() => url && void downloadUrl(url)} title={pick === 0 ? "the original photo, untouched" : "this slide, the original file"}>
          ↓ This slide
        </button>
        {onRetry !== undefined && (
          <button
            type="button"
            disabled={!canRetry}
            title={
              pick === 0
                ? "The original has no Retry"
                : canRetry
                  ? "Make this slide again"
                  : st === "done"
                    ? "This slide is done"
                    : st === "failed" && !prompted
                      ? "The photo wasn't read for this slide · Make again"
                      : "This slide is still running"
            }
            onClick={() => j && canRetry && onRetry(j)}
          >
            ↺ Retry slide
          </button>
        )}
        {onMakeAgain && (
          <button type="button" onClick={onMakeAgain}>
            Make again
          </button>
        )}
      </div>
    </div>
  );
}
