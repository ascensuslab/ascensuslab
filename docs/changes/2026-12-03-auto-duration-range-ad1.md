# AD1 · "Auto" duration on every video model with a reference video (2026-12-03)

**Asked** (Bartolic, 12-03): "in video models where there's no auto mode, we can implement our own auto mode, where
whenever we input a reference video, it just automatically sets the output to that length of the video."

**What was there.** DU1 (11-30) already gave the Duration *menu* an "Auto · 9 s" option = the reference video's length,
but only on models whose duration is a list of lengths (Wan 3.0, Seedance, Kling 3.0…). DR1 (12-02) turned range durations
(MAGI 2 4–30, Kling 4.0 3–30, Vidu, Grok, HappyHorse, Wan 2.7 / 2.6 Flash / 2.2, Seedance 1 Pro, Gemini Omni, Bach,
Tencent Vega) into a slider with a number box — those had no Auto.

**What changed.**
- `lib/studio/play.ts`: `durationRange` (a duration with min / max and no list), `rangeLength` (the video's length
  snapped to the step from min, a tie → the longer, clamped to min–max: 9.4 s → 9, 9.5 → 10, 2 → 4 on 4–30, 40 → 30).
  `autoDurationOf` offers Auto on a range too; `withAutoDuration` gives a range row `auto: { on, seconds }`.
- `InputsPanel.tsx` `RangeControl`: an "Auto" toggle before the slider when the row has `auto`. On: the slider (dimmed)
  and the box show the length Auto sends ("…" while the video's length is read; Generate waits, as DU1). Moving the
  slider or typing a number = a hand-picked length (Auto off); tapping Auto while on turns it off at that length.
- Same rules as DU1: Auto is the starting value when a reference video is in and no length was picked; with no reference
  video there is no Auto and the model's default is used. The price and the run get the resolved number. Smart (the
  provider's own auto, −1) stays where a model has it. The Playground never shows Auto (Studio only).
- Character swap (video) is untouched: its recipe already makes the video the source clip's length.

Gates: tsc 0 · eslint 0 on the touched files · wan:golden 7/7 · studio:play-golden 112/112 (+3 AD1, one on the real
catalog: Gemini Omni 1.2 Flash i2v, a 9.4 s video → the body sends 9).
