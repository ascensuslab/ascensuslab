"use client";

// The swap lightbox's stage (2026-09-29 · lightbox-4a, design/handoff-image 2/LIGHTBOX-BATCH.md; the strip made
// plain in grid-groups, Daniel: "we went overkill with that effect — just display them regularly, and put the
// original LAST, not first"). A row, centred: [strip 96 px] 28 [the picture] 28 [96 px spacer — keeps the picture
// centred].
//   The picture: the picked one (the ORIGINAL file, never a thumb), at the outputs' own ratio, as
//     tall as the lightbox's media (min(680 px, 100vh − 220 px)) and never wider than the row
//     allows; radius 14, a 3 px #efece6 frame, the 0 24 60 shadow, object-fit: cover. Nothing ever
//     covers it. Compare (C, the top bar's pill — off while the original is picked): the original
//     sits under the picked output, the output is clipped with inset(0 0 0 X%); a drag anywhere on
//     the picture moves X (the line 2 px #efece6, the 30 px ↔ handle, "Original" bottom-left,
//     "2 / 4" bottom-right). X is the Lightbox's (it survives switching outputs), 50 % by default.
//   The strip: outputs 1…n, then the original LAST ("orig") — plain 78×104 cards r10 in one column, 10 px apart,
//     no tilt, no overlap, no spread, nothing moves on the picked one; a 3 px frame, #efece6 on the picked card,
//     #2a2826 on the others; a mono label chip bottom-left. The column is centred on the picture; on a short
//     window the cards shrink (same 3:4) so the column never outgrows it. A click picks; when a card has the
//     focus, the focus follows the pick (keys), so no second card ever looks selected.
// Phone (≤ 700 px): the picture full width, and under it the same cards as a plain row (10 px apart,
// scrolling sideways when they don't fit), a tap picks; the LUT and Compare pills end the row (the top
// bar is hidden on phone). Compare drags with touch (the row swipe is kept off the picture while Compare is on).
// The lightbox id of a row opened on a later output ("<id>#2") comes from the gallery (the picture
// clicked in a batch group); swapLightboxId / parseSwapLightboxId live here so the gallery and the
// lightbox share them.
// LUT | no LUT (lut-toggle, 2026-09-29, Daniel: "add a lut and no lut version in lightbox to display too"):
// every output is stored twice — output_k.png (the LUT applied) and raw_k.png (the raw decode). The
// Lightbox's switch (L; LutPill — the top bar's before Compare, the phone's in the row) says which one
// the PICTURE shows for the picked output (rawShown); the strip's cards stay graded (they are for picking),
// the picked one wearing a "raw" chip while the raw shows; Compare compares the shown file with the
// original ("2 / 4 · raw" on it). The raws are warmed only once the raw view is on (16-bit PNGs).

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type SyntheticEvent } from "react";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";

/** The Studio lightbox id of a swap row opened on its output `index` (0-based): "<id>" for the
 *  first, "<id>#2", "<id>#3"… after. */
export const swapLightboxId = (id: string, index: number): string => (index > 0 ? `${id}#${index + 1}` : id);

/** → the row id and the output (1-based) a Studio lightbox id asks for ("<id>" = output 1). */
export function parseSwapLightboxId(id: string | null): { id: string; result: number } | null {
  if (id == null) return null;
  const m = /^(.+)#(\d+)$/.exec(id);
  return m ? { id: m[1], result: Math.max(1, Number(m[2])) } : { id, result: 1 };
}

/** The pictures' ratios read so far (width / height), for the page's life: the box keeps the
 *  outputs' ratio from the first frame on when a row is opened again. */
const ratios = new Map<string, number>();
/** The originals already asked for (the rest of a batch loads once the picked one has). */
const warmed = new Set<string>();

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The raw decode shown for the pick (0 = the original, k = output k): output k's raw file while the
 *  LUT is off and the row has it; "" = the graded file shows (LUT on, the original, no raws). */
export const rawShown = (raws: readonly string[] | undefined, pick: number, lut: boolean): string =>
  !lut && pick > 0 ? (raws?.[pick - 1] ?? "") : "";

/** The LUT | no LUT pill (L; Compare's pill): lit "LUT" = the graded file (the default), dark "no LUT" =
 *  the raw decode; 40 % while the original is picked. Both words share one cell, so it keeps its width
 *  when it flips. The top bar's carries the key; the phone's (its strip row) does not. */
export function LutPill({
  lut,
  disabled,
  keyHint = true,
  onToggle,
}: {
  lut: boolean;
  disabled: boolean;
  keyHint?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`st-lbcmp st-lblut${lut ? " on" : ""}`}
      aria-pressed={lut}
      disabled={disabled}
      title="The graded picture (LUT) or the raw decode (no LUT) · L"
      onClick={onToggle}
    >
      <span className="w">
        <span className={lut ? undefined : "alt"}>LUT</span>
        <span className={lut ? "alt" : undefined}>no LUT</span>
      </span>
      {keyHint && <span className="k">L</span>}
    </button>
  );
}

type Card = { k: number; url: string; label: string };

export default function SwapCompare({
  original,
  results,
  raws = [],
  pick,
  onPick,
  lut,
  onLut,
  compare,
  onCompare,
  split,
  onSplit,
}: {
  /** the canvas photo ("" = none — the strip has no "orig" card) */
  original: string;
  /** the graded outputs, in order */
  results: readonly string[];
  /** their raw decodes, paired 1:1 ([] = none: no LUT switch) */
  raws?: readonly string[];
  /** the picked picture: 0 = the original, k = output k */
  pick: number;
  onPick: (k: number) => void;
  /** the LUT is on (the Lightbox's switch): the graded file shows; off = the picked output's raw decode */
  lut: boolean;
  /** the phone's LUT pill (the desktop one is the top bar's) */
  onLut: () => void;
  /** Compare is on (the Lightbox's toggle); it shows only while an output is picked */
  compare: boolean;
  /** the phone's Compare pill (the desktop one is the top bar's) */
  onCompare: () => void;
  /** the compare line, % from the left */
  split: number;
  onSplit: (x: number) => void;
}) {
  const phone = useIsPhone();
  // outputs 1…n, then the original last (Daniel, 2026-09-29)
  const cards: Card[] = [
    ...results.map((url, i) => ({ k: i + 1, url, label: String(i + 1) })),
    ...(original ? [{ k: 0, url: original, label: "orig" }] : []),
  ];
  const raw = rawShown(raws, pick, lut);
  const main = pick === 0 ? original : raw || (results[pick - 1] ?? results[0] ?? "");
  const on = compare && pick > 0 && !!original;
  // the drag's X while the pointer is down (the Lightbox gets it on release — no re-render of
  // the whole lightbox per pointer move)
  const [dragX, setDragX] = useState<number | null>(null);
  const x = dragX ?? split;
  // re-render once a picture's ratio is known (the value lives in `ratios`)
  const [, setSeen] = useState(0);
  const ratio = [results[0], ...results, original].map((u) => (u ? ratios.get(u) : undefined)).find((r) => r != null) ?? 3 / 4;
  const onLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    const im = e.currentTarget;
    const url = im.getAttribute("src") ?? "";
    if (im.naturalWidth && im.naturalHeight && !ratios.has(url)) {
      ratios.set(url, im.naturalWidth / im.naturalHeight);
      setSeen((v) => v + 1);
    }
    // the picked picture is up: fetch the rest of the batch, so switching and Compare are instant
    // (the raw decodes too once the raw view is on — never before: twice the bytes for a rare look)
    for (const u of [...cards.map((c) => c.url), ...(raw ? raws : [])]) {
      if (warmed.has(u)) continue;
      warmed.add(u);
      const pre = new Image();
      pre.src = u;
      void pre.decode().catch(() => {}); // decoded ahead too: a 16-bit PNG takes a moment
    }
  };

  // the focus follows the pick while it is inside the strip (a clicked card, then 0–n / ↑ ↓)
  const stackRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = stackRef.current;
    const at = document.activeElement;
    if (!el || !(at instanceof HTMLElement) || !el.contains(at)) return;
    const on = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (on && on !== at) on.focus({ preventScroll: true });
  }, [pick]);

  const xAt = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    const w = el.clientWidth || r.width;
    return Math.round(clamp(((clientX - r.left - el.clientLeft) / w) * 100, 0, 100) * 10) / 10;
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragX(xAt(e.currentTarget, e.clientX));
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragX != null) setDragX(xAt(e.currentTarget, e.clientX));
  };
  const up = () => {
    if (dragX == null) return;
    onSplit(dragX);
    setDragX(null);
  };

  const stack = (
    <div
      ref={stackRef}
      className="st-lbstack"
      role="group"
      aria-label="The outputs and the original"
      style={{ "--c": cards.length } as CSSProperties}
    >
      {cards.map((c) => (
        <button
          key={c.k}
          type="button"
          className={`st-lbcard${c.k === pick ? " on" : ""}`}
          aria-pressed={c.k === pick}
          aria-label={c.k ? `Output ${c.k}` : "The original"}
          title={c.k ? `Output ${c.k} · ${c.k}` : "The original · 0"}
          onClick={() => onPick(c.k)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(c.url, 200)} alt="" onError={thumbFallback} draggable={false} decoding="async" />
          <span className="lb">{c.label}</span>
          {raw && c.k === pick && <span className="rw">raw</span>}
        </button>
      ))}
    </div>
  );

  const picture = (
    <div
      className={`st-lbpic${on ? " cmp" : ""}`}
      style={{ "--ar": ratio } as CSSProperties}
      onPointerDown={on ? down : undefined}
      onPointerMove={on ? move : undefined}
      onPointerUp={on ? up : undefined}
      onPointerCancel={on ? up : undefined}
      // while Compare is on, a sideways drag is the line, not the phone's row swipe
      onTouchStart={on ? (e) => e.stopPropagation() : undefined}
      onTouchEnd={on ? (e) => e.stopPropagation() : undefined}
    >
      {on && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="under" src={original} alt="" draggable={false} />
      )}
      {main && (
        // the original file, as the lightbox stage always shows it (the Download is this file).
        // No decoding="async": on a switch the last picture stays up until the next one is ready
        // (async may paint the box empty meanwhile)
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={main}
          alt={pick ? `Output ${pick}${raw ? " · no LUT" : ""}` : "The original"}
          draggable={false}
          onLoad={onLoad}
          style={on ? { clipPath: `inset(0 0 0 ${x}%)` } : undefined}
        />
      )}
      {on && (
        <>
          <i className="ln" style={{ left: `${x}%` }} aria-hidden />
          <i className="hd" style={{ left: `${x}%` }} aria-hidden>
            ↔
          </i>
          <span className="tg">Original</span>
          <span className="tg r num">
            {pick} / {results.length}
            {raw && " · raw"}
          </span>
        </>
      )}
    </div>
  );

  if (phone) {
    return (
      <div className="st-lbstrip phone">
        {picture}
        <div className="st-lbprow">
          {stack}
          {raws.length > 0 && <LutPill lut={lut} disabled={pick === 0} keyHint={false} onToggle={onLut} />}
          <button
            type="button"
            className={`st-lbcmp${on ? " on" : ""}`}
            aria-pressed={on}
            disabled={pick === 0 || !original}
            onClick={onCompare}
          >
            Compare
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="st-lbstrip">
      {stack}
      {picture}
      <span className="sp" aria-hidden />
    </div>
  );
}
