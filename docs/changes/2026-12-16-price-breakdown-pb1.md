# PB1 · Generate's price, step by step on hover — and the prices that were wrong — 2026-12-16

**Asked (Bartolic, 12-16 11:14Z):** "does the prices accurately reflect on website? i feel like we should show the price
breakdown of the generate button if u hover on it".

## Were the prices right? (checked 12-16, free Atlas quotes on the team key, OpenRouter's list, the providers' pages,
## and what past runs' LLM steps really cost — `workflow_steps.usd`)

| Generate | Before | Now |
|---|---|---|
| Plain models | Atlas's quote of the exact body: right | unchanged (a Smart length is quoted at the model's longest: "≤") |
| Motion control, HappyWan / Prime, the depth maps, SAM 3 | right | unchanged |
| Motion control, **3D previs** | **$0.40 low at 10 s** ($0.60 at 15 s): Wan 3.0 also bills the clip it watches | `clayUsdOf` = (seconds made + the clip's seconds, at most 15) × $0.04 |
| Motion control, Gemini's two reads | left out (≈ $0.013 a press) | counted: scene ≈ $0.003, her pictures ≈ $0.01 (the runs' real average) |
| Pose control, **Seedream 5.5 Edit** | Atlas's **list** price: ≈ 35 % high on the team key (30 % off) | the list tiers × the account's share, read once from a free quote (`useAtlasShare`) |
| Describe & generate, Seedream | one flat $0.054 at every size | each picture's size and pictures sent, at the account's share |
| Seedance creative | right (Neon ≈, Seedance quoted) | a Smart length shows "≤" |
| Carousel, Krea 2, Qwen 2.1 | right (Krea 2 / Qwen RunPod seconds not measured) | unchanged |
| Dubbing + Lip-sync, **her line** | the lip-sync priced on the reel's seconds | on her line's seconds (LatentSync and VEED bill the audio) |

Not changed (small, noted): GPT Image 2.6 / Grok in Describe & generate's table vs the quote; VEED $0.013 vs $0.0132/s;
a Seedance creative repair (a second Neon ≈ $0.10) only happens when its check fails and is not in the price.

## What changed

- `lib/studio/priceLines.ts` (pure): a press as lines — step, model, who bills it (Atlas · OpenRouter · RunPod · the
  app's key · the agency's plan), its price for the whole press, its count; `linesTotal` is the price on the button.
- `composer/PriceTip.tsx` + `composer.css .pt-*`: the card on the popup glass above Generate (HoverTips' place and
  timing: a mouse after 300 ms, the keyboard on focus; never on a phone, never over a disabled Generate). The button's
  long `title` sentence is gone where the card shows (a blocked Generate still says why).
- Every Generate hands its lines: the plain model (`StudioPlay`), Motion control (`hwPriceLines`), Seedance creative,
  Pose control (`swapPriceLines`), Carousel (`carouselPriceLines`), Describe & generate, Krea 2 (`krea2PriceLines`),
  Qwen 2.1 (`qwen21PriceLines`), Dubbing + Lip-sync (`voicePriceLines`).
- `useAtlasShare`: one free quote per model per page load (a 1×1 picture as a data: URI) → the `discount` Atlas answers.

## Checks

`npm run price-lines:golden` 7/7 (new), `happywan:golden` 46/46 (clay repinned: 8 s $0.32 → $0.64), `seedance-creative`
39, `character-swap` 434, `describe` 82, `voice-engine` 55, `carousel:bulk` 75, `studio:play` 143, `wan:golden`, tsc 0,
lint 0 errors.
