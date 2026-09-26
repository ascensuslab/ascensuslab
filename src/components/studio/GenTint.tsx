"use client";

// The generation card's tint (CARD.md §2, "5a · quiet palette", 2026-09-26): four very blurred
// circles in the source clip's own colours, drifting slowly from Generate until the video fades
// in — no words, no clock. The stage is felt, not read: calm while queued, widest while
// generating (cardTint.ts has the table and the maths). One requestAnimationFrame loop drives
// every working card (onFrame); a failed card freezes where it was and its colours go 85 %
// toward --bad over 0.4 s (a CSS transition); `leaving` fades the whole tint out over 0.9 s
// while the video comes into focus, then `onGone`.

import { useEffect, useId, useRef, useState } from "react";
import {
  BLEND_S,
  circleAt,
  circleOpacity,
  circleSize,
  easeOutCubic,
  lerpParams,
  onFrame,
  paramsOf,
  prefersReducedMotion,
  type TintParams,
  type TintStage,
} from "@/components/studio/cardTint";

type Blend = { from: TintParams; to: TintParams; at: number };

/** A stable per-card phase (s) so cards started together don't drift in step. */
function phaseOf(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return (Math.abs(h) % 6000) / 100;
}

function paramsAt(b: Blend, now: number): TintParams {
  return b.at < 0 ? b.to : lerpParams(b.from, b.to, easeOutCubic((now - b.at) / BLEND_S));
}

function paint(wraps: (HTMLElement | null)[], dots: (HTMLElement | null)[], p: TintParams, t: number, frozen: boolean) {
  for (let i = 0; i < 4; i++) {
    const w = wraps[i];
    const d = dots[i];
    if (!w || !d) continue;
    const c = circleAt(i, t, frozen ? 0 : p.amp);
    w.style.transform = `translate(${c.x.toFixed(2)}%, ${c.y.toFixed(2)}%)`;
    d.style.transform = `scale(${p.scale.toFixed(3)})`;
    d.style.opacity = circleOpacity(p).toFixed(3);
  }
}

export default function GenTint({
  palette,
  stage,
  failed,
  leaving,
  seed,
  onGone,
}: {
  palette: readonly string[];
  stage: TintStage;
  failed: boolean;
  leaving: boolean;
  seed: string;
  onGone: () => void;
}) {
  const wraps = useRef<(HTMLSpanElement | null)[]>([]);
  const dots = useRef<(HTMLElement | null)[]>([]);
  const blend = useRef<Blend>({ from: paramsOf(stage), to: paramsOf(stage), at: -1 });
  const grainId = `st-grain-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // read once: under prefers-reduced-motion the circles never move (amp 0) and stages jump
  const [reduced] = useState(prefersReducedMotion);
  const [phase] = useState(() => phaseOf(seed));
  // the first render's positions; from then on the loop (or the stage effect) writes the DOM
  const [initial] = useState(() => {
    const p = paramsOf(stage);
    return [0, 1, 2, 3].map((i) => {
      const c = circleAt(i, phase, reduced ? 0 : p.amp);
      return {
        wrap: `translate(${c.x.toFixed(2)}%, ${c.y.toFixed(2)}%)`,
        scale: `scale(${p.scale.toFixed(3)})`,
        opacity: circleOpacity(p).toFixed(3),
      };
    });
  });

  // a stage change: blend from where the circles are now over 0.4 s (ease-out cubic)
  useEffect(() => {
    const b = blend.current;
    const now = performance.now() / 1000;
    const target = paramsOf(stage);
    if (reduced) {
      b.from = b.to = target;
      b.at = -1;
      paint(wraps.current, dots.current, target, now + phase, true);
      return;
    }
    b.from = paramsAt(b, now);
    b.to = target;
    b.at = now;
  }, [stage, reduced, phase]);

  // the shared loop, while the card works (a failed card freezes where it is)
  const running = !failed && !reduced;
  useEffect(() => {
    if (!running) return;
    return onFrame((now) => paint(wraps.current, dots.current, paramsAt(blend.current, now), now + phase, false));
  }, [running, phase]);

  return (
    <span
      className={`st-vtint${leaving ? " out" : ""}`}
      aria-hidden
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && leaving) onGone();
      }}
    >
      <span className="blur">
        {palette.slice(0, 4).map((c, i) => {
          const s = circleSize(i);
          return (
            <span
              key={i}
              className="w"
              ref={(el) => {
                wraps.current[i] = el;
              }}
              style={{ transform: initial[i].wrap }}
            >
              <i
                ref={(el) => {
                  dots.current[i] = el;
                }}
                style={{
                  width: s,
                  height: s,
                  margin: `${-s / 2}px 0 0 ${-s / 2}px`,
                  background: failed ? `color-mix(in oklch, var(--bad) 85%, ${c})` : c,
                  transform: initial[i].scale,
                  opacity: initial[i].opacity,
                }}
              />
            </span>
          );
        })}
      </span>
      <svg className="grain">
        <filter id={grainId}>
          <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves={2} stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#${grainId})`} />
      </svg>
    </span>
  );
}
