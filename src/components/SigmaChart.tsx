"use client";

import sigmasData from "@/lib/sigmas.json";

// sigmas[scheduler][steps] = float[] (length steps+1, runs 1.0 → 0.0)
const TABLE = sigmasData as Record<string, Record<string, number[]>>;
const MAX_STEPS = 30;

const curveOf = (scheduler: string, steps: number): number[] | null => {
  const s = Math.min(Math.max(Math.round(steps) || 1, 1), MAX_STEPS);
  return TABLE[scheduler]?.[String(s)] ?? null;
};

type Props = {
  scheduler: string;
  steps: number;
  dual?: boolean;
  split?: number; // stage-1 steps (steps_to_run); stage 2 = remainder
  scheduler2?: string;
};

export default function SigmaChart({
  scheduler,
  steps,
  dual = false,
  split = 0,
  scheduler2 = scheduler,
}: Props) {
  const W = 320;
  const H = 96;
  const PAD = 6;

  const c1 = curveOf(scheduler, steps);
  if (!c1) return null;
  const n = c1.length - 1; // = clamped steps
  const c2 = dual ? curveOf(scheduler2, steps) : null;
  const splitIdx = dual ? Math.max(1, Math.min(n - 1, Math.round(split) || 1)) : -1;

  const x = (i: number) => PAD + (i / Math.max(1, n)) * (W - 2 * PAD);
  const y = (sig: number) => PAD + (1 - sig) * (H - 2 * PAD); // σ=1 top, σ=0 bottom

  const line = (arr: number[], from: number, to: number) =>
    arr
      .slice(from, to + 1)
      .map((v, k) => `${k === 0 ? "M" : "L"} ${x(from + k).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(" ");

  return (
    <div className="sigma-wrap">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="sigma-chart"
        preserveAspectRatio="none"
      >
        {/* baseline (σ=0) */}
        <line x1={PAD} y1={y(0)} x2={W - PAD} y2={y(0)} className="sig-axis" />

        {!dual && (
          <>
            <path d={line(c1, 0, n)} className="sig-line" />
            {c1.map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r={1.6} className="sig-dot" />
            ))}
          </>
        )}

        {dual && c2 && (
          <>
            {/* stage 1: first split points of scheduler-1's schedule */}
            <path d={line(c1, 0, splitIdx)} className="sig-line s1" />
            {/* stage 2: remaining points of scheduler-2's schedule */}
            <path d={line(c2, splitIdx, n)} className="sig-line s2" />
            {c1.slice(0, splitIdx + 1).map((v, i) => (
              <circle key={`a${i}`} cx={x(i)} cy={y(v)} r={1.6} className="sig-dot s1" />
            ))}
            {c2.slice(splitIdx).map((v, i) => (
              <circle
                key={`b${i}`}
                cx={x(splitIdx + i)}
                cy={y(v)}
                r={1.6}
                className="sig-dot s2"
              />
            ))}
            {/* split marker */}
            <line
              x1={x(splitIdx)}
              y1={PAD}
              x2={x(splitIdx)}
              y2={H - PAD}
              className="sig-split"
            />
          </>
        )}
      </svg>
      <div className="sigma-foot">
        <span>σ 1.0 → 0.0 · {n} steps</span>
        {dual && (
          <span className="sig-splitlbl">
            split @ {splitIdx} &nbsp;
            <b className="s1">stage 1: {splitIdx}</b> ·{" "}
            <b className="s2">stage 2: {n - splitIdx}</b>
          </span>
        )}
      </div>
    </div>
  );
}
