"use client";

// Her turn (UI2, 2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI2-references.md §6; the handoff's CHANGES.md
// §6, direction D · Sheet; DECISIONS.md 7: `characters.turn` = { base, frames, width, height }, frames at `${base}/00.webp` …).
//   The stage (.ch-stage — characters.css, UI1): 300 wide and at least 472 high beside the sheet at 1440, full width × 380
//   above it at 390, on --m-tile with the hairline.
//   With a turn: her frames stacked (6° apart at 60), one shown at a time; once they are all read the turn plays once (one
//   frame each 53 ms — not under reduced motion) and rests on frame 6; a drag across her turns her (one frame per
//   width × 1.15 / 60 px), ← → step one frame, Play (36 × 36, top right) plays one full turn; a dashed ring on her floor with
//   the 7 px dot where she faces (at 45 % behind her). Dragged: grabbing, the ring solid, Play hidden. The phone: the same by
//   touch.
//   Without a turn: the body-front figure (none for a man) and the five numbers it is made from, 01 08 09 10 11, as chips at
//   the bottom (filled on --m-sel, missing dashed). That is all it says.
//   "Make her turn" and "Making her turn" (CHANGES §6 "later") are not built.
// The maths are slotsModel's (frameAt, stepFrame, floorDot — pinned by scripts/characters-ui-golden.mts (o)); `frame` /
// `dragging` are the golden's (a frame shown first, no play-once; the dragging look).

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { BODY_SLOT } from "@/lib/characterSlots";
import type { WanGender } from "@/lib/wan/types";
import { SLOT_COPY, TURN_PLAY_MS, TURN_REST_FRAME, floorDot, frameAt, slotFigure, stepFrame, type Turn, type TurnNeed } from "./slotsModel";

/** a turn's frame i: `${base}/00.webp` … (two digits) */
export const turnFrameUrl = (base: string, i: number): string => `${base.replace(/\/+$/, "")}/${String(i).padStart(2, "0")}.webp`;

const reducedMotion = (): boolean => {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

export type TurnStageProps = {
  /** her turn (slotsModel.turnOf), else null */
  turn: Turn | null;
  /** the five numbers it is made from, each filled or missing (slotsModel.turnNeeds) */
  needs: readonly TurnNeed[];
  gender?: WanGender;
  phone?: boolean;
  /** the golden's: the frame shown first (then nothing plays on its own) */
  frame?: number;
  /** the golden's: the dragging look */
  dragging?: boolean;
};

export default function TurnStage({ turn, needs, gender = "woman", phone = false, frame: first, dragging = false }: TurnStageProps) {
  const frames = turn?.frames ?? 0;
  const rest = Math.min(TURN_REST_FRAME, Math.max(0, frames - 1));
  const [frame, setFrameState] = useState(() => (first !== undefined && frames ? ((first % frames) + frames) % frames : rest));
  const [drag, setDrag] = useState(dragging);
  const at = useRef(frame);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const grab = useRef<{ x: number; from: number; width: number } | null>(null);
  const read = useRef(0);
  const played = useRef(first !== undefined);

  const show = (f: number) => {
    at.current = f;
    setFrameState(f);
  };
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  /** one full turn from the frame shown, one frame each 53 ms, back where it started */
  const play = () => {
    if (!frames) return;
    stop();
    const from = at.current;
    let k = 0;
    timer.current = setInterval(() => {
      k += 1;
      show((from + k) % frames);
      if (k >= frames) stop();
    }, TURN_PLAY_MS);
  };
  useEffect(() => {
    const t = timer;
    return () => {
      if (t.current) clearInterval(t.current);
    };
  }, []);

  /** a frame read (or refused): once all are, the turn plays once — not under reduced motion */
  const onFrameRead = () => {
    read.current += 1;
    if (read.current < frames || played.current) return;
    played.current = true;
    if (!reducedMotion()) play();
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (!frames || (e.pointerType === "mouse" && e.button !== 0)) return;
    stop();
    played.current = true;
    grab.current = { x: e.clientX, from: at.current, width: e.currentTarget.clientWidth || 300 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // no capture: the moves still come while the pointer stays on her
    }
    setDrag(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const g = grab.current;
    if (!g) return;
    const f = frameAt(e.clientX - g.x, g.width, frames, g.from);
    if (f !== at.current) show(f);
  };
  const onPointerEnd = () => {
    if (!grab.current) return;
    grab.current = null;
    setDrag(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!frames || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
    e.preventDefault();
    stop();
    played.current = true;
    show(stepFrame(at.current, e.key === "ArrowRight" ? 1 : -1, frames));
  };

  if (!turn || !frames) {
    const fig = slotFigure(BODY_SLOT, gender);
    return (
      <div className="ch-stage none" title={SLOT_COPY.turnMadeFrom} data-turn="none">
        <span className="ring" aria-hidden="true" />
        {fig && (
          <span className="sfig" aria-hidden="true">
            <span className={fig}>
              <i />
              <b />
            </span>
          </span>
        )}
        <span className="ch-needs" aria-hidden="true">
          {needs.map((nd) => (
            <span key={nd.n} className={nd.filled ? "n" : "n miss"}>
              {nd.nn}
            </span>
          ))}
        </span>
        <button type="button" className="hit" aria-label={SLOT_COPY.turnMadeFrom} />
      </div>
    );
  }

  const dot = floorDot(frame, frames);
  return (
    <div className={drag ? "ch-stage is-drag" : "ch-stage"} title={SLOT_COPY.turnTip} data-turn={frames}>
      <span className="ring" aria-hidden="true">
        <span className={dot.back ? "dot back" : "dot"} style={{ left: `${dot.x}%`, top: `${dot.y}%` }} />
      </span>
      <span className="floor" aria-hidden="true" />
      <span className="tfw" aria-hidden="true">
        {Array.from({ length: frames }, (_, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} className={i === frame ? "tf on" : "tf"} alt="" src={turnFrameUrl(turn.base, i)} decoding="async" draggable={false} onLoad={onFrameRead} onError={onFrameRead} />
        ))}
      </span>
      <button
        type="button"
        className="hit drag"
        aria-label={SLOT_COPY.turnAria}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onKeyDown={onKeyDown}
      />
      <button
        type="button"
        className="play"
        title={SLOT_COPY.play}
        aria-label={SLOT_COPY.play}
        onClick={() => {
          // Play before all the frames are read cancels the play-once (as a drag or a key does)
          played.current = true;
          play();
        }}
      >
        <svg width={phone ? 17 : 15} height={phone ? 17 : 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 12a8 8 0 1 1-2.34-5.66 M20 4v4h-4" />
        </svg>
      </button>
    </div>
  );
}
