# DR1 · A range setting is a slider, not a bare box (2026-12-02)

**Asked** (Bartolic, 12-02): in the Video Studio, MAGI 2's Duration was a plain text field; Kling the same. Wanted:
Atlas's look — a slider with a dot per second and the number box at its right.

**Why it happened.** A schema field with a numeric range and no list of values (`minimum` + `maximum`, e.g. MAGI 2's
`duration` 4–30) normalises to `kind: "slider"`, but `panelOf` turned every slider without options into the `number`
control — an unlabelled box with no range. Fields with an enum (Wan 3.0, Seedance, Kling 3.0 / O3) were never affected.
Tencent Vega's `oneOf [{ const: -1 }, { minimum, maximum }]` lost its range altogether.

**What changed.**
- `modelPageView.ts`: control `"range"` for a slider field with a finite min < max; `isRange`, `rangeValue` (snap to
  the step, clamp to the range — the one place a typed value becomes the sent value).
- `InputsPanel.tsx` `RangeControl`: `<input type=range>` + dots under the track (≤ 40 steps) + a 44 px number box;
  typing commits on Enter / blur, snapped and clamped, so an out-of-range value is never sent (the server's
  `validate.ts` still checks min / max as before). Used by the Studio and the Playground alike.
- `schema.ts`: a `oneOf` member with min + max gives the field its range (the const, Tencent's "Smart", is not offered).
- `playground.css` `.pg-range` / `.pg-rnum`; `composer.css` full width in the Studio bar.

**Affected Duration rows (Atlas schemas read 12-02):** MAGI 2 (all 3), Kling 4.0 + 4.0 Flash (image / text / reference /
edit), Vidu Q2 / Q3 / Q4 / Q1, Grok Imagine (all), HappyHorse 1.0 / 1.1, Wan 2.7, Wan 2.6 Flash, Wan 2.2, Seedance 1 Pro
(480/720/1080p), Gemini Omni, Bach 1.0, Tencent Vega. Any other range setting (guidance, strength…) gets the slider too.

Gates: tsc 0 · eslint 0 · wan:golden 7/7 · models:page-golden 297/311 (the 14 failing are the same as on main, unrelated:
chat-model counts) + 3 new DR1 checks.
