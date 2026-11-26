# 2026-11-26 · ST1g · Studio videos are in the Feed and open in the Studio from its lightbox

**Why.** Bartolic: "when video get made in studio it should be possible to open them in studio … through feed/history,
i mean though lightbox". On the live app, Adam's Studio video c40a (Wan 3.0 reference-to-video, a Trending reel plus
Valentine's bodies and faces sheets and an outfit) showed "Open in Studio" in History's lightbox and reopened with its
model, prompt, the reel, the three pictures and its settings. But it was not in the Feed at all.

**Cause.** The Feed lists a model run only when it carries a character (`jobs.ts isFeedRun`, the Playground's "a run
about nobody" rule). A Studio try carries one only when a character chip is tapped; c40a's pictures were added from the
sheet with no chip picked, so the run had no character and the Feed dropped it.

**What.**
- `jobs.ts isFeedRun`: a Studio try (`params.note` "Studio · …", `studio/play.ts isStudioNote`) is a feed run with or
  without a character. A Playground run about nobody still is not.
- `feed/useJobsFeed.ts FEED_BACKFILL`: the Video and Image views' backfill also asks for Studio tries
  (`params->>note.like.Studio*`), so older ones load there too.
- `studio/play.ts characterOfMedia` + `StudioPlay` Generate: with no chip picked, a try is sent as the character whose
  pictures it uses (storage path `characters/<account>/<character>/…`) when they are all one character's and she is in
  the list, so it sits under her in the Feed's character filter. The stamp still records the chip as it was.
- The lightbox already draws "Open in Studio" for any row with the Studio note and a run id (desktop: the Details panel
  under Download original; phone: the details sheet). Nothing changed there.

**Goldens.** `studio:play-golden` 20 → 21 (characterOfMedia), `models:run-golden` + 1 (a Studio try about nobody is a feed
run, a Playground one is not), `cache:golden` FEED_BACKFILL repinned (still 99/100: check (5) fails on main too,
untouched). No migration, no paid run.
