"use client";

// The generation bar's run column (REDESIGN_2026-09 §4; Studio 196 px, Bulk 210 px) — R7
// (Daniel 2026-09-26). Top → bottom:
//   1. Resolution — 3 cells;
//   2. Length — "Auto · 0:09" | "Custom"; Custom shows a slider (2 … `length.max` — the source
//      clip's whole seconds: a custom length never runs past the clip) with its value; or a fixed
//      cell such as Bulk's "Each clip’s own";
//   3. Ratio — ONE cell: the current ratio's tiny outlined shape + its label; a click cycles to
//      the next ratio (adaptive → 9:16 → 16:9 → 1:1 → 4:3 → 3:4 → adaptive);
//   4. Sound — ONE cell under the ratio (2026-09-26): a tiny speaker + "on" / "off"; a click
//      toggles (Wan's `audio`; default on = the clip's sound);
//   5. the cost (14 px mono) + its note;
//   6. the gear disc + the primary pill ("Generate ⌘⏎" / "Queue 12 clips ⌘⏎"), 46 px; blocked =
//      the verb stays, the reason sits under it, the pill dims (no `disabled`, so the title and the
//      click — onBlockedClick, e.g. the Atlas key dialog — work). `busy` (2026-09-26, Bulk's
//      "Uploading 3 of 12…") dims the pill the same way, its label says what runs, no reason line.
// No "Advanced" any more (the seed lives in Studio's Prompting sheet). Pure and props-driven.

import type { ReactNode } from "react";

type RunLength = {
  mode: "auto" | "custom";
  /** seconds "auto" means (the clip's length, capped) */
  auto: number;
  /** the custom length in seconds */
  value: number;
  /** the slider's top (default LENGTH_MAX): Studio passes the clip's whole seconds */
  max?: number;
  onChange: (next: { mode: "auto" | "custom"; value: number }) => void;
};

type RunPrimary = {
  label: ReactNode;
  /** keyboard hint, e.g. "⌘⏎" */
  shortcut?: string;
  onClick: () => void;
  /** set = blocked: the reason shown under the pill */
  blocked?: string;
  /** what a click on the blocked pill does (else nothing) */
  onBlockedClick?: () => void;
  /** set = a run is under way: the pill dims (a click does nothing) and the label says what
   *  runs; the reason line under it is not shown */
  busy?: boolean;
};

type RunRatio = {
  value: string;
  /** e.g. WAN_RATIOS: "adaptive", "9:16", "16:9", "1:1", "4:3", "3:4" — the order a click cycles */
  options: readonly string[];
  onChange: (r: string) => void;
};

type RunSound = {
  /** true = the video keeps sound (Wan's `audio`) */
  value: boolean;
  onChange: (v: boolean) => void;
};

export type RunColumnProps = {
  resolution: string;
  onResolution: (r: string) => void;
  resolutions?: readonly string[];
  length?: RunLength;
  /** a fixed length cell instead of Auto/Custom (Bulk: "Each clip’s own") */
  lengthLabel?: string;
  ratio?: RunRatio;
  sound?: RunSound;
  cost: string;
  costNote: ReactNode;
  gearOn?: boolean;
  onGear?: () => void;
  primary: RunPrimary;
  /** Bulk's 210 px column */
  wide?: boolean;
};

export const LENGTH_MIN = 2;
export const LENGTH_MAX = 30;

/** 9 → "0:09", 74 → "1:14". */
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function GearIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

/** A ratio's tiny outline: the long side 14 px; "adaptive" = a dashed square. */
function RatioShape({ r }: { r: string }) {
  const m = /^(\d+):(\d+)$/.exec(r);
  const [w, h] = m ? [Number(m[1]), Number(m[2])] : [1, 1];
  const long = 14;
  const sw = w >= h ? long : Math.round((long * w) / h);
  const sh = h >= w ? long : Math.round((long * h) / w);
  return <i className={`sh${m ? "" : " auto"}`} style={{ width: sw, height: sh }} aria-hidden />;
}

/** A 14 px speaker, stroked like the ratio shape: waves when on, a cross when off. */
function SoundGlyph({ on }: { on: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M1.75 5.25h2.1L7 2.6v8.8L3.85 8.75h-2.1z" />
      {on ? (
        <>
          <path d="M9.1 5.2a2.4 2.4 0 0 1 0 3.6" />
          <path d="M10.9 3.5a4.8 4.8 0 0 1 0 7" />
        </>
      ) : (
        <path d="M9.3 5.4l3 3.2M12.3 5.4l-3 3.2" />
      )}
    </svg>
  );
}

export default function RunColumn({
  resolution,
  onResolution,
  resolutions = ["480p", "720p", "1080p"],
  length,
  lengthLabel,
  ratio,
  sound,
  cost,
  costNote,
  gearOn,
  onGear,
  primary,
  wide,
}: RunColumnProps) {
  const busy = !!primary.busy;
  const blocked = busy || !!primary.blocked;
  const max = Math.max(LENGTH_MIN, Math.min(LENGTH_MAX, length?.max ?? LENGTH_MAX));
  const clamp = (v: number) => Math.min(max, Math.max(LENGTH_MIN, Math.round(v)));
  const ratioIdx = ratio ? Math.max(0, ratio.options.indexOf(ratio.value)) : 0;
  const ratioNow = ratio ? (ratio.options[ratioIdx] ?? ratio.value) : "";
  return (
    <div className={`st-run${wide ? " wide" : ""}`}>
      <div className="st-cells" role="radiogroup" aria-label="Resolution" title="Resolution">
        {resolutions.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={r === resolution}
            className={`st-cell${r === resolution ? " on" : ""}`}
            onClick={() => onResolution(r)}
          >
            {r}
          </button>
        ))}
      </div>

      {length ? (
        <div className="st-lengrp" role="group" aria-label="Length" title="Length">
          <div className="st-len">
            <button
              type="button"
              className={`st-cell${length.mode === "auto" ? " on" : ""}`}
              aria-pressed={length.mode === "auto"}
              title="Auto: as long as the clip"
              onClick={() => length.onChange({ mode: "auto", value: length.value })}
            >
              Auto · <span className="num">{fmtClock(length.auto)}</span>
            </button>
            <button
              type="button"
              className={`st-cell custom${length.mode === "custom" ? " on" : ""}`}
              aria-pressed={length.mode === "custom"}
              onClick={() => length.onChange({ mode: "custom", value: clamp(length.value || length.auto || 5) })}
            >
              Custom
            </button>
          </div>
          {length.mode === "custom" && (
            <div className="st-slide">
              <input
                type="range"
                min={LENGTH_MIN}
                max={max}
                step={1}
                value={clamp(length.value)}
                aria-label="Length in seconds"
                onChange={(e) => length.onChange({ mode: "custom", value: clamp(Number(e.target.value)) })}
              />
              <span className="num">{fmtClock(clamp(length.value))}</span>
            </div>
          )}
        </div>
      ) : (
        <span className="st-cell on" style={{ cursor: "default" }} title="Length">
          {lengthLabel ?? "Auto"}
        </span>
      )}

      {ratio && (
        <button
          type="button"
          className="st-cell st-ratio1"
          title="Aspect ratio · click to change"
          aria-label={`Aspect ratio: ${ratioNow === "adaptive" ? "adaptive" : ratioNow} · click to change`}
          onClick={() => ratio.onChange(ratio.options[(ratioIdx + 1) % ratio.options.length])}
        >
          <span className="k">Ratio</span>
          <RatioShape r={ratioNow} />
          <span className="num">{ratioNow === "adaptive" ? "auto" : ratioNow}</span>
        </button>
      )}

      {sound && (
        <button
          type="button"
          className="st-cell st-ratio1 st-sound1"
          title="Sound · click to change"
          aria-label={`Sound: ${sound.value ? "on" : "off"} · click to change`}
          onClick={() => sound.onChange(!sound.value)}
        >
          <span className="k">Sound</span>
          <SoundGlyph on={sound.value} />
          <span className="num">{sound.value ? "on" : "off"}</span>
        </button>
      )}

      <div className="st-cost">
        <b>{cost}</b>
        <span>{costNote}</span>
      </div>
      <div className="st-go">
        {onGear && (
          <button
            type="button"
            className={`st-gear${gearOn ? " on" : ""}`}
            title="Prompt settings"
            aria-label="Prompt settings"
            aria-pressed={!!gearOn}
            onClick={onGear}
          >
            <GearIcon />
          </button>
        )}
        <button
          type="button"
          className="st-primary"
          aria-disabled={blocked || undefined}
          title={primary.blocked}
          onClick={() => (busy ? undefined : blocked ? primary.onBlockedClick?.() : primary.onClick())}
        >
          {primary.label}
          {primary.shortcut && <span className="k">{primary.shortcut}</span>}
        </button>
      </div>
      {blocked && !busy && <span className="st-why">{primary.blocked}</span>}
    </div>
  );
}
