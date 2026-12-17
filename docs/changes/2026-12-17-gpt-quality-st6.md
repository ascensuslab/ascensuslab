# ST6 · GPT Image: Quality always in sight, high by default, moderation low — 2026-12-17

**Asked (Adam, relayed by Bartolic 12-17 13:28Z):** "please fix the quality thing for chatgpt because it creates in medium
quality" (screenshot: Image Studio, GPT Image 2.6 Sunburst Edit, Settings open from Complexity down; the try's Info:
Quality medium, 768x1024). Bartolic's word 13:28Z "yes go build" on: Quality always visible at the top of Settings,
default high on the GPT models, moderation low by default.

## What the runs say (production, read 12-17 ~13:35Z)

- A fresh Studio page started GPT Image 2.6 on **max** (ST1's ladder climbs to the top step: auto · low · medium · high ·
  xhigh · max), not medium. Every one of Adam's 49 plain GPT 2.6 Sunburst tries since 11:56Z went out at **medium ·
  moderation low · png** — the exact settings Describe & generate fixed its GPT makers at (52 Describe & generate tries of
  his before that, from 12-11). A page picks those up when an engine's try is opened in the Studio (Use again /
  `?from=`, `draftOfGeneration` carries every value sent), and a page's settings are kept in the browser, so medium stayed.
- The Quality row was there, first, but the open Settings scroll (`.st-setsopen`, max min(300px, 32vh)) and it had
  scrolled out of sight.

## What changed

- `components/studio/play/composer/PromptFoot.tsx`: the open Settings put Quality (a choice row named `quality`) in its
  own block above the scrolling rows, so it never scrolls away; every other row as before. Every model with a Quality
  choice gets it (GPT Image, Grok Image); a model without one is unchanged.
- `lib/studio/play.ts` `startValueOf` (the Studio's starting values; also the connector's `run`, Pose control, the clean
  batch): a quality ladder starts at its top step **up to high** (GPT Image 2.5 / 2.6 → high instead of max; xhigh and
  max are picked by hand); **moderation → low** where offered (GPT Image 2.5 / 2.6: auto · low; GPT Image 2 already
  defaults to low).
- `lib/studio/play.ts` `readDraft`: `StudioDraft.starts` (STARTS_V = 2). A page kept before ST6 drops a GPT Image model's
  kept Quality **medium** once, so Adam's page starts on high without him touching it; any other value (a GPT max, Grok's
  medium) stays, and a medium picked after ST6 stays.
- `lib/describeGenerate/generators.ts`: Describe & generate's GPT Image 2.6 Sunburst / Flare makers send quality **high**
  (moderation low, png as before); its ≈ price = the catalog's High row (1K $0.26, 2K $0.52, was $0.13 / $0.26). The same
  table makes the Carousel's and Pose control's GPT calls, so they go out at high too.
- `lib/outfitClean/definition.ts` `outfitMakerOf`: Clean outfits keeps GPT Image at **medium** (Adam's pick after his
  12-07 medium / high test), with its own `fixed` over Describe & generate's maker; the recipe, the estimate stand-ins
  and the clean batch's stamp read it.

Not touched: the Lightbox Edit's GPT Image 2 (its own Quality picker), the wider settings cleanup (rare rows folded
under "More", the Shape picker everywhere) — proposed, not asked for yet.

## Gates

tsc 0 · lint 0 errors · build clean · wan 7/7 · studio-play 144/144 (repins: a fresh / stored draft carries `starts`;
ST1 + AP1 GPT 2.6 start = high; new ST6 kept-page check) · studio-keep 51/51 (the round-trip draft carries `starts`) ·
describe 83/83 (new: GPT makers send high) · carousel-grid 49/49 (GPT grid call: high) · clean-batch 58/59 (the clean's GPT
body pinned at medium; the one red, G handlers, is red on main) · character-swap 434/434 · outfit-clean 164/164. Every
other golden: the 21 red on main are red the same way here, the rest green. Look: a throwaway dev page rendering
PromptFoot with GPT 2.6's fixture fields (light and dark, 1440 and 390, a short window scrolled to the bottom): Quality
stays on top reading high, Moderation low, 0 console errors.
