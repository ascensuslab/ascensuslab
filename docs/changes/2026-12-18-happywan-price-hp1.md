# HP1 — Motion control: the reel it watches priced by Atlas's own quote (2026-12-18)

**Ask** (Bartolic, 12-18 06:59Z): "can you check the prices showing in generate somehting is wrong with the prices";
07:01Z: "check for happywan and happywan prime we been getting 2$+ on a 720p video thats 15s".

## What was checked (free, read-only)
- Atlas `/model/calculate` on the team key + `/model/prediction/<job>` bills of the last days' runs, against the stamped
  quotes (`params.atlasUsd`).
- **HappyWan / Prime at 480p and 720p: right.** Atlas bills the reference reel's seconds as well as the video's (its
  readme: "Reference video seconds are billed at the same rate as output seconds"; Prime: at 60 %). 720p 15 s =
  $1.35 + $1.35 = $2.70 (Prime $2.00 + $1.20 = $3.19). Bills matched the app to the cent (12-13 720p 10 s: $1.80 shown,
  $1.80 billed; 12-17 480p 15 s: $1.35 / $1.35).
- **Wrong: Prime on an ESR tier.** Atlas bills Prime's reference seconds at 60 % of the *source* tier (720p-ESR → 480p),
  the app took 60 % of the ESR rate: 15 s at 720p-ESR showed $2.16, Atlas quotes $1.93 (1080p-ESR $4.32 vs $3.90).
- Also found, not changed here: GPT Image's quote is ~30 % above the bill (one medium 768×1024 picture: $0.034 vs
  $0.026 over 77 runs; Describe & generate with 3 pictures ~3.7×) — Atlas holds an estimate and settles on real tokens.
  Showing the real bill needs the app to record it per run; offered to the owner.

## Change
- `lib/happywan/model.ts` `hwWatchUsdPerS(outUsd, withReelUsd, reelSeconds)`: a second watched = (quote with the reel −
  quote without) / the reel's seconds (Atlas measures ≤ 45). `hwPriceLines` takes `watchUsdPerS`: the reel and her
  videos at that rate, the "at N %" share computed from it; absent → `inRate` × the output rate as before.
- `useHappyWan`: a second free quote, the same body + `reference_videos: [reel]` when the reel is on our storage; only
  a real quote counts (`quoted: true` — the price list's figure knows nothing of a reference video).
- Golden: `npm run happywan:golden` 47/47 (+1: Atlas's 12-18 numbers for Prime 720p-ESR, HappyWan 720p, a reel longer
  than the clip, every fallback).
