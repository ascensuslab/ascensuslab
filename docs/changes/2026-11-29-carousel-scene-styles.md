# SC1 · Carousel scene styles: Angle, Spot, Prop (2026-11-29)

**Ask (Daniel, with an 8-photo bathroom set as the example):** "we need more modes that will also change the environment
… not the actual complete change ofc but like a different angle a different prop in the same scene".

**Claim:** `src/lib/carousel/types.ts` (the styles, `SCENE_STYLES`, `isSceneStyle`, max 38 slides), `prompts.ts`
(`GEMINI_STYLES.angle/spot/prop`, `SCENE_RULES`, `BASE_SCENE_FACE` / `BASE_SCENE`, `buildScenePrompt`; `mergedPrompt`
and `buildSlidePrompt` take them), `start.ts` (the old server path: the face upload + reference for scene slides),
`builtins/scripts/carousel/{reading,plan}.js` + `scripts.generated.ts`, `builtins/carousel.ts` (the plan note),
`builtins.ts` (the script constants + an every-style parity check), `mcp/tools/carousel.ts` (the primer), the page
(`carouselView.ts` STYLE_COPY + plan state, `CarouselMode.tsx` step 3 in two groups, `carousel.css`), `docs/CAROUSELS.md`
(§1c / §2c / §2d / §3c), the goldens.

**Decision.**
- Three scene styles next to the four pose styles: **angle** (the same moment from a clearly different camera
  position), **spot** (she moves to another place in the same location), **prop** (she uses something that belongs in
  the scene). The location, outfit, hair, light and body stay; the camera and her place in the room move.
- Gemini's one reading call lists them after the pose styles under `SCENE_RULES`, which lifts "same spot, same camera"
  for them alone. A plan without scene styles reads byte for byte as before (the §1 golden).
- Nano Banana gets §2c (`BASE_SCENE_FACE`; §2d when she has no face picture) + a short paragraph: no "keep" details, no
  "holds it the same way" (those pinned the pose and the camera). A scene slide always sends her face reference: a new
  angle may show the face the photo hid.
- Off in the default plan (still 4 × 2 = 8 slides ≈ $0.23). Each 1–6; the cap is now 38 slides.
- The page: step 3 is two groups, "Her pose" (Now · Big · Moment · Pro) and "The scene" (Angle · Spot · Prop); Run and
  the price pinned at the foot; the step itself scrolls with the side. Trending's grid shows 8.
- Not A/B tested: no paid generation here. The wording is a first take for Daniel to try in the UI.

**Checked:** tsc 0 · lint 0 errors · build clean · wan:golden 7/7 · workflows-builtins 320/320 (carousel pin repinned
on purpose, + SC1 plan parity) · workflows-parity 536/536 · mcp-carousel 117/117 · workflows-routes 237/237 · quote
80/80 · carousel:golden: §1–§3 + the new §1c / §2c / §2d / §3c green; its (8a)/(8b) server checks fail the same 4 as on
main (no env) · studio:ui-golden 364/368 (the same 4 as main, `design/` files).
