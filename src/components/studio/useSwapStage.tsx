"use client";

// A swap row's lightbox stage for the pages that show generations rows outside the Studio store
// (cap3-history, 2026-09-29 — History › Videos and the character page): the Studio lightbox's swap parts
// (studio/Lightbox.tsx — lightbox-4a, grid-groups, lut-toggle) as one hook the page's MediaLightbox calls
// per item. The Studio and the Bulk › Photos lightbox keep their own copies (unchanged).
//   pickOf    — the picked picture of row `id`: "<id>#k" (swapLightboxId — a group's picture k clicked)
//               opens on output k; 1–n / 0 / ↑ ↓ change it until the lightbox moves to another item or
//               closes. 0 = the original, k = output k.
//   urlOf     — the item's url = the picked picture as shown (graded; its raw decode while the LUT is off;
//               the canvas), so the top bar's ↓, D and the phone's Download follow the pick.
//   media     — SwapCompare: the picture, outputs 1…n and "orig" LAST in the strip, Compare; on phone the
//               row with the LUT and Compare pills.
//   top       — "2 / 4" ("2 / 4 · raw", "original"), the LUT | no LUT pill (L; hidden without raws) and
//               Compare (C) — both disabled on the original.
//   keys      — 1–n pick an output, 0 the original, ↑ ↓ walk the strip (clamped), C = Compare, L = the LUT.
//   keysLine  — "↑ ↓ · 0–n · esc" on a row with pictures.
//   shellId   — the id MediaLightbox knows the open row by ("<id>#2" → "<id>").
// Compare, its line and the LUT switch last while the lightbox stays open (off, 50 %, LUT on each open).
// The rail and the foot stay the page's (SwapRail / SwapFoot, studio/SwapRailParts.tsx, fed pick + lut).

import { useState, type ReactNode } from "react";
import SwapCompare, { LutPill, parseSwapLightboxId, rawShown } from "@/components/studio/SwapCompare";
import { swapOf } from "@/components/studio/studioJobs";
import type { Job } from "@/lib/jobs";

/** A swap row's finished outputs, their raw decodes ([] = none) and its original ("" = none). */
export type SwapFrame = { results: readonly string[]; raws: readonly string[]; original: string };

export const swapFrameOf = (j: Job): SwapFrame => ({
  results: j.status === "done" ? (j.images ?? []) : [],
  raws: j.status === "done" ? (j.rawImages ?? []) : [],
  original: swapOf(j)?.canvasUrl ?? "",
});

/** The swap stage of a lightbox whose open item is `openId` ("<id>" or "<id>#k"; null = closed). */
export function useSwapStage(openId: string | null) {
  const want = parseSwapLightboxId(openId);
  const [seen, setSeen] = useState(openId);
  const [picked, setPicked] = useState<number | null>(null);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(50);
  // the LUT switch (true = the graded files): LUT on each open, kept across outputs and rows
  const [lut, setLut] = useState(true);
  if (seen !== openId) {
    setSeen(openId);
    setPicked(null);
    if (openId === null) {
      setCompare(false);
      setSplit(50);
      setLut(true);
    }
  }

  const pickOf = (id: string, f: SwapFrame): number => {
    const w = want?.id === id ? (picked ?? want.result) : 1;
    return w === 0 && f.original && f.results.length ? 0 : Math.min(Math.max(1, f.results.length), Math.max(1, w));
  };
  const urlOf = (f: SwapFrame, pick: number): string | undefined =>
    f.results.length ? (pick === 0 ? f.original : rawShown(f.raws, pick, lut) || f.results[pick - 1]) : undefined;
  /** pick a picture of the open row (0 = the original) → false when it has no such picture */
  const select = (f: SwapFrame, k: number): boolean => {
    if (!f.results.length || k < 0 || k > f.results.length || (k === 0 && !f.original)) return false;
    setPicked(k);
    return true;
  };

  const media = (f: SwapFrame, pick: number): ReactNode =>
    f.results.length ? (
      <SwapCompare
        original={f.original}
        results={f.results}
        raws={f.raws}
        pick={pick}
        onPick={(k) => select(f, k)}
        lut={lut}
        onLut={() => setLut((v) => !v)}
        compare={compare}
        onCompare={() => setCompare((c) => !c)}
        split={split}
        onSplit={setSplit}
      />
    ) : null; // working / failed: the status word

  const top = (f: SwapFrame, pick: number): ReactNode => {
    if (!f.results.length) return null;
    const on = compare && pick > 0;
    const raw = rawShown(f.raws, pick, lut);
    return (
      <>
        <span className="st-lbpos">{pick === 0 ? "original" : `${pick} / ${f.results.length}${raw ? " · raw" : ""}`}</span>
        {f.raws.length > 0 && <LutPill lut={lut} disabled={pick === 0} onToggle={() => setLut((v) => !v)} />}
        {f.original && (
          <button
            type="button"
            className={`st-lbcmp${on ? " on" : ""}`}
            aria-pressed={on}
            disabled={pick === 0}
            title="Compare with the original · C"
            onClick={() => setCompare((c) => !c)}
          >
            Compare<span className="k">C</span>
          </button>
        )}
      </>
    );
  };

  const keys = (e: KeyboardEvent, f: SwapFrame, pick: number): boolean => {
    if (e.metaKey || e.ctrlKey || e.altKey || !f.results.length) return false;
    if (e.key === "c" || e.key === "C") {
      e.preventDefault();
      if (pick > 0 && f.original) setCompare((c) => !c);
      return true;
    }
    if ((e.key === "l" || e.key === "L") && f.raws.length) {
      e.preventDefault();
      if (pick > 0) setLut((v) => !v);
      return true;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      // the strip's visual order: outputs 1…n, the original last; clamped at both ends
      e.preventDefault();
      const order = [...f.results.map((_, i) => i + 1), ...(f.original ? [0] : [])];
      const at = Math.max(0, order.indexOf(pick));
      select(f, order[Math.min(order.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))]);
      return true;
    }
    if (!/^[0-9]$/.test(e.key) || !select(f, Number(e.key))) return false;
    e.preventDefault();
    return true;
  };

  const keysLine = (f: SwapFrame | null | undefined): string | undefined =>
    f?.results.length ? `↑ ↓ · ${f.original ? 0 : 1}–${f.results.length} · esc` : undefined;

  /** the open row's id as MediaLightbox knows it ("<id>#2" → "<id>" when `has` it) */
  const shellId = (has: (id: string) => boolean): string | null => (want && has(want.id) ? want.id : openId);

  return { lut, pickOf, urlOf, media, top, keys, keysLine, shellId };
}
