"use client";

// One photo of a Bulk › Carousels batch, in the monitor's side panel (2026-10-04 — SwapItemDetail's pattern: a
// click on a row swaps the batch rail for this; the same row, Escape or "← Batch" bring it back). Read-only over
// the engine snapshot (items + gens), so Realtime and the reconcile flow in:
//   1. the photo — p-001 · name · size, the state, sent / elapsed, the reading's facts (the shot type and the face
//      line: "face reference sent · face fully visible" / "no face reference — face hidden"), what it kept;
//   2. the slides — one row per slide by idx: its thumb (a click opens the lightbox on it), "moment 1", its state
//      and the pose sentence the reader wrote (a declined / failed one: the reason, and ↺ Retry — that slide
//      only, POST /api/carousel/retry);
//   3. its cost — the slides that ran × $0.028 on the Atlas key + the reading (app).

import SidePanel from "@/components/ui/SidePanel";
import { photoId } from "@/components/bulk/PhotoGrid";
import type { CarouselBatchView } from "@/components/bulk/batchData";
import type { ItemRow } from "@/components/bulk/batchEngineCore";
import { carouselItemView, carouselStatus, slideTileState, slidesLine } from "@/components/bulk/carouselRowView";
import { clock, photoName, photoSize } from "@/components/bulk/swapRowView";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";
import { CAROUSEL_USD_PER_SLIDE, DECLINED_COPY, faceLine, slideLabel } from "@/lib/carousel/types";
import { fmtUsd } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import "@/components/bulk/bulkCarousel.css";

const hhmm = (iso: string | null | undefined): string | null =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : null;
const posUsd = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export default function CarouselItemDetail({
  it,
  e,
  v,
  onBack,
  onOpen,
  onRetrySlide,
}: {
  it: ItemRow;
  e: BatchEngine;
  v: CarouselBatchView;
  onBack: () => void;
  /** open the lightbox on slide k (1-based) */
  onOpen: (itemId: string, slide: number) => void;
  onRetrySlide: (generationId: string) => void;
}) {
  const view = carouselItemView(it, e.gens);
  const cancelled = e.batch?.status === "cancelled";
  const status = carouselStatus(view, !!e.transient[it.id], cancelled);
  const read = view.slides.find((s) => s.cp.faceVisible)?.cp;
  const keep = read?.keep?.length ? read.keep : (read?.analysis?.keep ?? []);
  const first = view.slides[0]?.gen;
  const ends = view.slides.map((s) => (s.gen.completed_at ? Date.parse(s.gen.completed_at) : NaN)).filter(Number.isFinite);
  const settled = view.state === "done" || view.state === "failed";
  const elapsed = first ? ((settled && ends.length ? Math.max(...ends) : e.now) - Date.parse(first.created_at)) / 1000 : null;
  let atlas = 0;
  let readUsd = 0;
  for (const s of view.slides) {
    readUsd += posUsd(s.gen.params?.analysisUsd);
    if (s.gen.status !== "failed") atlas += posUsd(s.gen.params?.atlasUsd) || CAROUSEL_USD_PER_SLIDE;
  }
  const size = photoSize(it);
  return (
    <SidePanel bare className="st-mrail bc-detail">
      <div className="hd">
        <button type="button" className="st-link" onClick={onBack} title="Back to the batch · esc">
          ← Batch
        </button>
        <b>
          {photoId(it.idx)} · {photoName(it)}
        </b>
        <span className={`st ${status.tone}`}>● {status.word}</span>
      </div>
      <div className="ph">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl(it.source_url, 200)} onError={thumbFallback} alt="" />
        <span>
          <b>The photo{size ? ` · ${size}` : ""}</b>
          {read?.shot ? <span>{read.shot}</span> : null}
          {read?.faceVisible ? <span>{faceLine(read.faceVisible)}</span> : null}
          <span>
            {first ? `sent ${hhmm(first.created_at)}` : cancelled ? "never sent" : "not sent yet"}
            {elapsed !== null ? ` · ${clock(elapsed)}` : ""}
          </span>
          <span>{view.state === "failed" ? (view.error ?? "failed") : slidesLine(view) || "—"}</span>
        </span>
      </div>
      {keep.length > 0 && (
        <div>
          <span className="st-label">Kept</span>
          <div className="keep">
            {keep.map((k, i) => (
              <span key={i}>{k}</span>
            ))}
          </div>
        </div>
      )}
      <span className="st-label">
        Slides and poses · {view.slides.length || v.slides}
      </span>
      <div className="bc-slides">
        {view.slides.map((s) => {
          const st = slideTileState(s);
          const url = st === "done" ? s.gen.image_urls?.[0] : undefined;
          const bad = st === "declined" || st === "failed";
          return (
            <div key={s.gen.id} className="bc-srow">
              <button
                type="button"
                className={`t${st === "run" ? " run" : ""}`}
                title={url ? `Open ${slideLabel(s.cp)}` : slideLabel(s.cp)}
                onClick={() => onOpen(it.id, s.cp.idx)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(url ?? it.source_url, 200)} onError={thumbFallback} alt="" loading="lazy" />
              </button>
              <span>
                <b>
                  {slideLabel(s.cp)} · {st === "run" ? (s.gen.status === "pending" ? (s.cp.sentence ? "queued" : "reading the photo") : "generating") : st}
                </b>
                {s.cp.sentence ? <span className="sent">{s.cp.sentence}</span> : null}
                {bad ? <span className="bad">{st === "declined" ? DECLINED_COPY : (s.gen.error ?? "failed")}</span> : null}
              </span>
              {bad && !cancelled && view.state !== "failed" && (
                <button type="button" className="st-link" onClick={() => onRetrySlide(s.gen.id)} title="That slide only, on your Atlas key — no reading again">
                  ↺ Retry
                </button>
              )}
            </div>
          );
        })}
        {view.slides.length === 0 && <span className="st-label">Not sent yet — {v.slides} slides planned.</span>}
      </div>
      <div className="cost st-mrail-cost">
        <div className="r">
          <span>Nano Banana · Atlas key</span>
          <span className="num">{fmtUsd(atlas)}</span>
        </div>
        <div className="r">
          <span>Reading · app</span>
          <span className="num">{fmtUsd(readUsd)}</span>
        </div>
      </div>
    </SidePanel>
  );
}
