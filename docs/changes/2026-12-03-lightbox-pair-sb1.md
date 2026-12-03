# SB1 · The Lightbox keeps Original / New side by side (2026-12-03)

**Why (the owner, with two screenshots of Try 19):** "here we have side by side, but when i click on lightbox we dont have
side by side anymore". The Video Studio's Character swap · video shows its final video beside the reel it was made from
(12-02: "in the final step i wanna see the video side by side with original"), both playing together. A click opened THE
lightbox (LB1) on the new video alone: the try's lightbox items (`outputLightbox.ts` `stepItems(videoSwapSteps(…))`) never
carried the reel, so the lightbox's own Side by side (ComparePair, U9 — which needs a "Made from" original) was not even
offered. A click on the stage's Original opened nothing at all (its URL was no item).

**The change**
- `videoSwapSteps` gives the Video step its `original` (the try's reel, `VideoTryView.reel`); `stepItems` turns a step with
  an original into an item **Made from** it (`Original` · "The reel it was made from") that is a **pair** (`LbItem.pair`).
  An old try without its reel stays as it was (the video alone, no Made from).
- **A pair opens Side by side** (`Lightbox.tsx`): the mode is now "the viewer's choice while the lightbox is open, else the
  item's own" (`compareOnOf(wanted, item, hasSource)`; `compareWanted` is `null` until c or the button is used, and back to
  `null` on close). So the Video opens as the pair, from the stage or by the arrows from another step; c / the button turns
  it off for the rest of that open; a fresh open starts over. Every other item: off on open, as before (the Feed unchanged).
- **A pair goes round together** (`ComparePair.tsx`): its output loops, and the linked original starts over with it (the
  output's seek back to 0, and its time jumping back — in case a browser loops without a seek event) — as on the Studio's
  stage, where the new video is the reel's first seconds. Otherwise the U9 rules hold (own controls unlink; the shared
  "Together" bar; ⇄ Swap sides; the original muted, the output at the app's volume).
- The stage's Original opens the same pair (`SwapVideoTry` VideoStage: `onZoom(url)`, not the reel's own URL).
- The phone gets the same (PhoneLightbox draws ComparePair when the lightbox says so: "Side by side ✓").

**Guards** — `scripts/studio-play-golden.mts` SB1 (the Video Made from the reel, a pair, its compare source; the other steps
single; no reel → as before; the stage's Original opens the pair) 115/115 · `scripts/feed-ui-golden.mts` (m) SB1
(`compareOnOf`; a pair opens Side by side, its output loops; a pair without a file stays single; the phone) 299/299 ·
`scripts/slots-lightbox-golden.mts` F **repinned**: the close reset is `setCompareWanted(null)` (was `false`) 51/51.

**Checked** — the real Lightbox rendered (esbuild + Playwright) with Try 19's items built as StudioPlay builds them, the
reel and the new video cut from a project reel (10 s and 5 s, as a swap's video is the reel's first seconds): opens on the
pair, tags `Original reel-r1` · `Output Video`, Made from the reel; over 9 s the original stayed within 0.04 s of the new
video (median 0.02) and both went round twice together (the original never ran past 4.9 s); c → single, kept across ← →,
the button → back; Escape and open again → the pair; opened on the Keyframe then → → the pair; no reel → single, no button;
390: the pair, "Side by side ✓"; 0 console errors (besides the harness's missing stills and image resizer). Shots:
`/mnt/project-files/lightbox-pair/lightbox-pair-*.png`.

## SB1b · the console errors the live check showed (2026-12-03, after SB1 went live)

Opening Try 19's video in the live Lightbox logged three console errors: one was SB1's (a 403), two an older bug's (400s).
- **The reel's Made from thumb** (SB1's). The row's VideoStill went down its still chain for the reel: the resized
  `<key>.poster.jpg` failed, then the poster route refused it (403 — a Trending copy's key, `trends/media/…`, is not the
  viewer's, and that copy has no poster of its own). The source now carries its own still, `LbSource.poster`: the
  Studio's reel → the try's **Keyframe**, a frame of that reel on our storage (`videoSwapSteps` → `originalStill`); the
  Details row passes it to the thumb. No Keyframe → the reel's own poster, as before. (The pair's `<video poster>` still
  names the reel's missing poster; a missing video poster logs nothing.)
- **The Video Studio's live state** (MC1's, older — on the page load too). With the video Character swap open the page
  sent `custom: ""` (`engineLabel` fell through to `modelLabel("custom:character-swap-video")`, which is ""), and the
  live route refused every PUT (400 "model or custom: the engine that is open."): a console error per change, and
  Claude's `get_studio` showed a stale Studio. `engineLabel` names it now ("Character swap"), which also fills the
  strip's tile titles (`Try 19 · Character swap`, was `Try 19 · `).

Guards: `studio:play-golden` SB1b (the Keyframe still; no Keyframe → as before; engineLabel names the video swap and the
live state is taken, an empty custom still refused) 117/117 · `feed:ui-golden` (m) SB1b (the Made from row draws a
source's own still, else the poster by convention) 307/307. Harness: the row's thumb is the keyframe, no poster-route call.
