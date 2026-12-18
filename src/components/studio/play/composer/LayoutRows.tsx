"use client";

// LY1 (2026-12-18, docs/changes/2026-12-18-settings-layout-ly1.md): the two rows the Studio's Settings draw their own
// way, the same for every model — Pictures (GPT Image's n, Grok's num_images, …: one − n + stepper, only where the
// schema has one) and Duration (a list of lengths: Auto · Smart when the model has them, one slider over the lengths and
// the length it sends). A range Duration (MAGI 2) keeps InputsPanel's RangeControl, which already is that slider.

import type { FieldValue } from "@/components/models/modelsView";
import type { SettingRow } from "@/components/playground/modelPageView";
import { LIKE_VIDEO, SMART_DURATION } from "@/lib/studio/play";
import { secondsIn, type DurationParts } from "@/lib/studio/settingsLayout";

/** Pictures: − n + and how many one press can make */
export function PicturesStep({ row, value, steps, onValue }: { row: SettingRow; value: FieldValue | undefined; steps: readonly number[]; onValue: (v: FieldValue) => void }) {
  const on = row.options.find((o) => o.on);
  const raw = on ? Number(on.value) : typeof value === "number" ? value : Number(value ?? row.field.default ?? steps[0]);
  const cur = steps.includes(raw) ? raw : steps[0];
  const at = steps.indexOf(cur);
  // the value as the schema writes it (an enum of numbers, or a number field)
  const send = (n: number) => onValue(row.options.find((o) => Number(o.value) === n)?.value ?? n);
  return (
    <div className="pg-row ly-count" data-field={row.field.name}>
      <span className="l">{row.label}</span>
      <div className="ly-countc">
        <div className="pg-seg ly-step" role="group" aria-label={row.label}>
          <button type="button" aria-label="One picture less" disabled={at <= 0} onClick={() => send(steps[at - 1])}>
            −
          </button>
          <span className="n" aria-live="polite">
            {cur}
          </span>
          <button type="button" aria-label="One picture more" disabled={at >= steps.length - 1} onClick={() => send(steps[at + 1])}>
            +
          </button>
        </div>
        <span className="ly-note">per press · up to {steps[steps.length - 1]}</span>
      </div>
    </div>
  );
}

/** Duration: Auto (the reference video's length) and Smart (the model picks) when the model has them, the slider over
 *  its lengths, and the length it sends */
export function DurationPick({ row, onValue, parts }: { row: SettingRow; onValue: (v: FieldValue) => void; parts: DurationParts<SettingRow["options"][number]> }) {
  const { lengths, modes } = parts;
  const on = row.options.find((o) => o.on);
  const mode = on && modes.includes(on) ? on : null;
  const def = typeof row.field.default === "number" && row.field.default > 0 ? row.field.default : null;
  // where the slider stands: the length picked; under Auto the reference video's (the nearest length); under Smart the
  // model's default
  const want = !mode ? Number(on?.value ?? def ?? lengths[0].value) : mode.value === LIKE_VIDEO ? (secondsIn(mode.label) ?? def ?? Number(lengths[0].value)) : (def ?? Number(lengths[0].value));
  let at = 0;
  for (let i = 1; i < lengths.length; i++) if (Math.abs(Number(lengths[i].value) - want) < Math.abs(Number(lengths[at].value) - want)) at = i;
  const pct = (at / (lengths.length - 1)) * 100;
  const autoSecs = mode?.value === LIKE_VIDEO ? secondsIn(mode.label) : null;
  const readout = mode ? (mode.value === LIKE_VIDEO ? (autoSecs !== null ? `${autoSecs} s` : "…") : "—") : lengths[at].label;
  return (
    <div className="pg-row ly-dur" data-field={row.field.name}>
      <span className="l">{row.label}</span>
      <div className={`pg-range with-auto${mode ? " auto-on" : ""}`}>
        {modes.length ? (
          <div className="pg-seg ly-modes" role="group" aria-label={`${row.label} mode`}>
            {modes.map((o) => {
              const isOn = o === mode;
              const word = o.value === LIKE_VIDEO ? "Auto" : "Smart";
              return (
                <button
                  key={String(o.value)}
                  type="button"
                  aria-pressed={isOn}
                  className={isOn ? "on" : undefined}
                  title={o.value === LIKE_VIDEO ? (isOn ? "The reference video's length. Tap to set it by hand." : "Use the reference video's length") : isOn ? "The model picks the length. Tap to set it by hand." : "Let the model pick the length"}
                  // off → the length the slider stands on, as a hand-picked one
                  onClick={() => onValue(isOn ? lengths[at].value : o.value)}
                >
                  {word}
                </button>
              );
            })}
          </div>
        ) : null}
        <div className="track">
          <input
            type="range"
            aria-label={row.label}
            aria-valuetext={lengths[at].label}
            min={0}
            max={lengths.length - 1}
            step={1}
            value={at}
            style={{ ["--pct" as string]: `${pct}%` }}
            onChange={(e) => onValue(lengths[Number(e.target.value)].value)}
          />
        </div>
        <span className="pg-rnum ly-secs" title={mode?.value === SMART_DURATION ? "The model picks the length" : undefined}>
          {readout}
        </span>
      </div>
    </div>
  );
}
