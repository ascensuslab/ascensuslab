"use client";

// The generation bar's run column (REDESIGN_2026-09 §4; Studio 196 px, Bulk 210 px). Round 2
// ("4b", 2026-09-26 — CHANGES.md §8 + Daniel's overrides): labels dropped, 28 px cells, gap 6,
// everything inside the 236 px bar. Top → bottom:
//   1. Resolution — 3 cells;
//   2. Length — "Auto · 0:09" | "Custom". Custom picked = the same row turns into a narrow "Auto"
//      cell + the Custom cell holding the slider (2 … `length.max` — the source clip's whole
//      seconds) and its value; or a fixed cell such as Bulk's "Each clip’s own";
//   3. Ratio and Sound side by side, two half-width cells: the ratio's tiny outlined shape + its
//      label (a click cycles adaptive → 9:16 → 16:9 → 1:1 → 4:3 → 3:4) · a speaker + "on" / "off"
//      (a click toggles Wan's `audio`);
//   4. the cost (16 px mono) + its 10.5 px note — while the primary is blocked, the REASON takes the
//      note's place (same line, --text-2; nothing is added under the pill);
//   5. the gear disc + the primary pill ("Generate ⌘⏎" / "Queue 12 clips ⌘⏎"), 44 px; blocked =
//      the verb stays, the pill dims (no `disabled`, so the title = the reason and the click —
//      onBlockedClick, e.g. the Atlas key dialog — work). `busy` (Bulk's "Uploading 3 of 12…")
//      dims the pill the same way and its label says what runs.
// Studio › Image and Bulk › Photos (uniform, 2026-09-29 — Daniel: "The two bars share one shell and one run
// column. Only the cells that differ in function may differ in content. Nothing may differ in geometry."):
// `image` = Steps · Batch · Seed in the rows of 1–3 (the same 28 px cells, gap 6), the rest as above:
//   1. Steps — one cell: "Steps", the slider (20–80 in steps of 5; the filled part --text), the value mono;
//   2. Batch — ×1 ×2 ×3, one cell each, the Resolution row's cells (the picked one --select; cap3
//      2026-09-29: ×4 is gone — it ran past the worker's 900 s);
//   3. Seed  — one cell: "Seed", a mono field (empty = "random", a new seed each run; digits only, at most
//      10), ✕ back to random when set, the dice (picks one and keeps it);
//   (phone only: `more` — rows before the cost, Studio › Image's Clothing switch)
//   the cost carries `costUnit` ("/ image") small after it; no gear (no prompt sheet), so the pill fills
//   the row — its bottom and right edges are the video pill's.
// Pure and props-driven.

import type { CSSProperties, ReactNode } from "react";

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
  /** set = blocked: the reason shown in the cost note's place (and the pill's title) */
  blocked?: string;
  /** what a click on the blocked pill does (else nothing) */
  onBlockedClick?: () => void;
  /** set = a run is under way: the pill dims (a click does nothing) and the label says what
   *  runs; no reason is shown */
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

/** Studio › Image / Bulk › Photos: the three rows in place of resolution · length · ratio | sound. */
export type RunImageCells = {
  steps: { value: number; min: number; max: number; step: number; onChange: (n: number) => void };
  /** `per`: what one batch is per — "run" (Studio, the default) · "photo" (Bulk › Photos) */
  batch: { value: number; options: readonly number[]; onChange: (n: number) => void; per?: string };
  /** `onChange` gets the field's digits ("" = random again) */
  seed: { value: number | null; onChange: (digits: string) => void; onRoll: () => void; onClear: () => void };
};

type VideoCells = {
  resolution: string;
  onResolution: (r: string) => void;
  resolutions?: readonly string[];
  length?: RunLength;
  /** a fixed length cell instead of Auto/Custom (Bulk: "Each clip’s own") */
  lengthLabel?: string;
  ratio?: RunRatio;
  sound?: RunSound;
  image?: undefined;
};

type ImageCells = {
  image: RunImageCells;
  resolution?: undefined;
  onResolution?: undefined;
  resolutions?: undefined;
  length?: undefined;
  lengthLabel?: undefined;
  ratio?: undefined;
  sound?: undefined;
};

export type RunColumnProps = (VideoCells | ImageCells) & {
  cost: string;
  /** small after the cost, e.g. "/ image" */
  costUnit?: string;
  costNote: ReactNode;
  gearOn?: boolean;
  onGear?: () => void;
  primary: RunPrimary;
  /** Bulk's 210 px column */
  wide?: boolean;
  /** phone: rows between the cells and the cost (Studio › Image's Clothing switch) */
  more?: ReactNode;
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

/** The Image rows (see the header): Steps · Batch · Seed, each 28 px. */
function ImageRows({ steps, batch, seed }: RunImageCells) {
  // the filled part of the track, 0–100 %
  const p = ((steps.value - steps.min) / Math.max(1, steps.max - steps.min)) * 100;
  return (
    <>
      <div className="st-cell st-steps" title="Sampling steps: more is slower, finer" style={{ "--p": `${p}%` } as CSSProperties}>
        <span className="l">Steps</span>
        <input
          type="range"
          min={steps.min}
          max={steps.max}
          step={steps.step}
          value={steps.value}
          aria-label="Steps"
          onChange={(e) => steps.onChange(Number(e.target.value))}
        />
        <span className="num">{steps.value}</span>
      </div>
      <div
        className="st-cells st-batch"
        role="radiogroup"
        aria-label={`Batch: images per ${batch.per ?? "run"}`}
        title={`Batch: images per ${batch.per ?? "run"}`}
      >
        {batch.options.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === batch.value}
            className={`st-cell${n === batch.value ? " on" : ""}`}
            onClick={() => batch.onChange(n)}
          >
            <span className="num">×{n}</span>
          </button>
        ))}
      </div>
      <div className="st-cell st-seed" title="Seed: empty = a new random seed each run">
        <span className="l">Seed</span>
        <input
          className="num"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          value={seed.value ?? ""}
          placeholder="random"
          aria-label="Seed (empty = random each run)"
          onChange={(e) => seed.onChange(e.target.value.replace(/\D/g, "").slice(0, 10))}
        />
        {seed.value !== null && (
          <button type="button" className="b" title="Random each run" aria-label="Clear the seed (random each run)" onClick={seed.onClear}>
            ✕
          </button>
        )}
        <button type="button" className="b" title="Pick a seed and keep it" aria-label="Pick a random seed and keep it" onClick={seed.onRoll}>
          <Dice />
        </button>
      </div>
    </>
  );
}

/** A die (the seed's dice button). */
function Dice() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
      <rect x="2" y="2" width="12" height="12" rx="3" />
      <circle cx="5.6" cy="5.6" r=".9" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r=".9" fill="currentColor" stroke="none" />
      <circle cx="10.4" cy="10.4" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function RunColumn(props: RunColumnProps) {
  const { cost, costUnit, costNote, gearOn, onGear, primary, wide, more } = props;
  // the Video rows' inputs (none on the Image column)
  const vid = props.image ? null : props;
  const resolutions = vid?.resolutions ?? ["480p", "720p", "1080p"];
  const length = vid?.length;
  const lengthLabel = vid?.lengthLabel;
  const ratio = vid?.ratio;
  const sound = vid?.sound;
  const busy = !!primary.busy;
  const blocked = busy || !!primary.blocked;
  const max = Math.max(LENGTH_MIN, Math.min(LENGTH_MAX, length?.max ?? LENGTH_MAX));
  const clamp = (v: number) => Math.min(max, Math.max(LENGTH_MIN, Math.round(v)));
  const ratioIdx = ratio ? Math.max(0, ratio.options.indexOf(ratio.value)) : 0;
  const ratioNow = ratio ? (ratio.options[ratioIdx] ?? ratio.value) : "";
  return (
    <div className={`st-run${wide ? " wide" : ""}`}>
      {!vid ? (
        props.image && <ImageRows {...props.image} />
      ) : (
        <>
          <div className="st-cells" role="radiogroup" aria-label="Resolution" title="Resolution">
            {resolutions.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={r === vid.resolution}
                className={`st-cell${r === vid.resolution ? " on" : ""}`}
                onClick={() => vid.onResolution(r)}
              >
                {r}
              </button>
            ))}
          </div>

          {length ? (
            length.mode === "custom" ? (
              <div className="st-len custom-on" role="group" aria-label="Length" title="Length">
                <button
                  type="button"
                  className="st-cell"
                  aria-pressed={false}
                  title={`Auto: as long as the clip (${fmtClock(length.auto)})`}
                  onClick={() => length.onChange({ mode: "auto", value: length.value })}
                >
                  Auto
                </button>
                <div className="st-cell on st-slide" title="Custom length">
                  <input
                    type="range"
                    min={LENGTH_MIN}
                    max={max}
                    step={1}
                    value={clamp(length.value)}
                    aria-label="Custom length in seconds"
                    onChange={(e) => length.onChange({ mode: "custom", value: clamp(Number(e.target.value)) })}
                  />
                  <span className="num">{fmtClock(clamp(length.value))}</span>
                </div>
              </div>
            ) : (
              <div className="st-len" role="group" aria-label="Length" title="Length">
                <button
                  type="button"
                  className="st-cell on"
                  aria-pressed
                  title="Auto: as long as the clip"
                  onClick={() => length.onChange({ mode: "auto", value: length.value })}
                >
                  Auto · <span className="num">{fmtClock(length.auto)}</span>
                </button>
                <button
                  type="button"
                  className="st-cell custom"
                  aria-pressed={false}
                  onClick={() => length.onChange({ mode: "custom", value: clamp(length.value || length.auto || 5) })}
                >
                  Custom
                </button>
              </div>
            )
          ) : (
            <span className="st-cell on" style={{ cursor: "default" }} title="Length">
              {lengthLabel ?? "Auto"}
            </span>
          )}

          {(ratio || sound) && (
            <div className="st-rs">
              {ratio && (
                <button
                  type="button"
                  className="st-cell st-ratio1"
                  title="Ratio · click to change"
                  aria-label={`Aspect ratio: ${ratioNow === "adaptive" ? "adaptive" : ratioNow} · click to change`}
                  onClick={() => ratio.onChange(ratio.options[(ratioIdx + 1) % ratio.options.length])}
                >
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
                  <SoundGlyph on={sound.value} />
                  <span className="num">{sound.value ? "on" : "off"}</span>
                </button>
              )}
            </div>
          )}
        </>
      )}
      {more}

      <div className="st-cost">
        <b>
          {cost}
          {costUnit && <small> {costUnit}</small>}
        </b>
        {/* blocked: the reason replaces the note (the 236 px bar has no room for another row) */}
        {blocked && !busy && primary.blocked ? <span className="why">{primary.blocked}</span> : <span>{costNote}</span>}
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
    </div>
  );
}
