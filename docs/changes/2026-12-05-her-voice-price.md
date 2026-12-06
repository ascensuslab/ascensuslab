# 2026-12-05 — RV1c price fix · Generate's price counts her voice

## The bug (production, 2026-12-05)
Studio, Wan 3.0 480p, duration 5 s, Her voice on, Real voice (lip-sync), VEED, Rewrite out loud on, a 77-character line.
Generate showed **$0.20** ("≈ $0.20 a try, on your Atlas key"). The try cost **$0.51**: her line came out 8.57 s after the
rewrite, so `withHerVoice` / `pickDuration` raised the video to 10 s ($0.40), and the automatic lip-sync pass
(VEED $0.013/s × 8.57 s ≈ $0.11) came on top. The button counted neither.

## What changed (only the price shown — Generate, the voice chain and the pass are unchanged)
- `src/lib/voice/herVoice.ts`: `lineSecondsGuess` (typed chars × 0.12 s with Rewrite out loud, × 0.09 s without — measured,
  high end on purpose), `methodFor` (the method Generate really uses; `prepare` now calls it too, same rule),
  `herVoicePriceOf` (the video's inputs through `withHerVoice` — the raised duration, the native audio off — her line's
  seconds, the lip-sync pass = the engine's price per second × her line's seconds) and `herVoicePriceText` (total, "≈",
  the tooltip).
- `useHerVoice.ts`: `ui.reused` — the line Generate would reuse now (same her, voice, text, Rewrite out loud, place);
  its exact `seconds` price the try.
- `StudioPlay.tsx`: with `herVoice.ui.active`, the estimate request carries the inputs Generate will send with her line,
  and the button / tooltip add the lip-sync pass. Her voice off or hidden: request, label and tooltip byte-identical.
- With her voice the duration is never Smart (`pickDuration` never sends -1), so the "≤" wording gives way to "≈" while
  her line is a guess, nothing once the reused line gives its exact length.

## The production case now
- Guessed (77 × 0.12 = 9.24 s → 10 s): button **≈ $0.52**; tooltip "≈ $0.52 a try: video $0.40 (10 s for her line of about
  9.2 s) + her voice $0.12 (VEED). The final price follows her line's real length. On your Atlas key."
- Reused line (8.57 s → 10 s): button **$0.511**; tooltip "≈ $0.511 a try: video $0.40 (10 s for her line of 8.6 s) + her
  voice $0.111 (VEED). On your Atlas key."
- Lip-sync price not loaded yet: the video only, "her voice's lip-sync pass (VEED) is extra".

## Verified / not verified
- Verified: `npm run voice:her-golden` (new cases: the guess, the method, the prod case guessed and exact, Smart, Imitation,
  no text, price not loaded), tsc, lint, `wan:golden` 7/7, build.
- Not verified: no browser walk; the $0.40 is the estimate route's figure as reported in production, not re-read; Imitation
  with no line yet prices its audio input with an empty URL (refused by validation → the estimate is read off the other
  inputs, the price list's tier).
