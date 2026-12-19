# 2026-12-19 · EV2 follow-up — Skin tone without pale patches, photo wheel zoom

After EV2 (#529) went live. Found in the cloud review (headless Chromium, software GPU, the 8 s test reel).

## Video · Skin tone / Undertone left the brows, nostrils and lips pale
The tone used the skin mask S of the warp pass, and S has the smoothing cut-outs baked in
(`(1 - feat.r)`: eyes ×1.18, brows ×1.10, outer lips ×1.06, two nostril ellipses, blurred). Fine for smoothing,
wrong for a tone: at Skin tone +80 the skin went tan and those zones stayed the old colour, so the brows showed
as white bands, two light dots beside the nose, lavender lips.

Fix: the warp pass writes a third target, `o2.r = St` = the same skin mask before the cut-outs
(`targets.ts` MRT `c2`, `pipeline.ts` binds it as `uT` on unit 7 of the main pass). The tone block in `main.ts`
reads `St`; `featGuard` still keeps the eyes (`m.a`) and the teeth (`m.g`) out. Smoothing, conceal, even tone,
glow keep S as before. Same atlas in preview and export (pure function of the snapshot).

## Photo · wheel zoom, "0" / Space after a slider
- The stage's wheel zoom was React `onWheel` (passive): `preventDefault` logged
  "Unable to preventDefault inside passive event listener invocation" on every wheel step. Now a native
  `wheel` listener with `{ passive: false }` on the stage (same 1.15 step, 1–4×).
- "0" (reset zoom) and Space (pan) were ignored while a slider had focus (`tagName !== "INPUT"`), i.e. right
  after any slider drag. `typingIn()` now only lets text fields swallow those keys.

## Gates
`npx tsc --noEmit` 0 · eslint on the touched files 0 · `npm run video-editor:test` 646/648 (the 1 fail is
render-fx "rendu classique inchangé", failing on main in the cloud too; 1 skipped) · harness export of a 2 s reel
with Skin tone +80: H.264 High, moov first, brows dark.
