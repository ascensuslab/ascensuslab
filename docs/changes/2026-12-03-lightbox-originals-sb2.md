# SB2 · Every generation is Made from its original — Side by side works on all of them (2026-12-03)

**Why (the owner, after SB1):** "Lightbox already should have some sort of side-by-side. I'm pretty sure in the past we
had Lightbox which had side-by-side views. So this should be in any new generation that is generated; it should have
side-by-side view from that original content." The lightbox's Side by side (U9, 10-13: the c key and the button) has
always been there, but it only shows when an item has a "Made from" source of its own kind on our storage
(`compareSourceOf`), and most new generations had none. Walked live on All generations (120 outputs, 12-03 03:00Z):

| What | Made from | Side by side |
|---|---|---|
| Character swap (44) | nothing | none |
| Describe & generate (4) | nothing | none |
| Seedream / Qwen / MiniMax / Nano Banana edits from the Studio (31) | nothing | none |
| MAGI-2 (2) | nothing | none |
| Carousel slides (22) | her **face** | against the face |
| Character swap · video, Wan reference-to-video (17) | the clip, her pictures | against the clip ✓ |

Why: a Character swap's row is Seedream's step (sent the depth map and her pictures, not the picture it reproduces — that
is the run's `place`); a Carousel's is Nano Banana's (the run's `photo` is her picture); the Studio's plain tries and
MAGI-2 send plain web addresses (`reference_images`, `reference_image_urls`, `reference_videos`), which the Feed only read
as `{ url, type }` entries. In the Studio's own lightbox, a swap's steps and the carousel's slides carried nothing, and a
plain try only its sources while it was the try on show.

**The change**
- `LbSource.original` marks the content an output was made from; `compareSourceOf` plays the marked one (of the output's
  kind, on our storage) wherever it stands in the list, else the first of the kind as before.
- **All generations, a character's Made with, Saved, an original's box** (`feed/feedItems.ts`):
  - the runs read (moved to `feed/useFeedRuns.ts`, shared) takes three short strings of each run's inputs —
    `place` (Character swap, Describe & generate), `photo` (Carousel), `reel` (the video swap) — as `FeedRunInfo.from`
    (`runFromOf`); a stored entry without it is read again. Each output carries it (`FeedItem.from`, `fromOfRun`: "Original ·
    The picture it reproduces", "Her picture · The picture the slides are made from", "Original · The reel it was made
    from", else "The picture it was made from");
  - `sourcesOf` = the list as before + `withOriginal`: the run's original first (or that row marked when it is already
    one; a video made from a reel keeps its Clip — the reel as it was sent); else a video's Clip, a swap's / carousel's
    Photo, the first Trending file of the output's kind (`isTrendingFile`: our storage under `trends/`, `trending/`,
    `uploads/<user>/trending/`);
  - a model's own run (a Studio try, a Playground run: the step "run") lists its plain web addresses too
    (`runMediaOf`: in the inputs' order, a video by its ending, a sound left out) — so an edit is Made from every
    picture it was sent and a MAGI-2 video from its reel. A recipe's step still lists only its `{ url, type }` entries
    (a swap's depth map and her pictures are not what it was made from);
  - Saved reads the runs for its lightbox only (`withRunFrom` — its tiles stay the rows' own); an original's box (OG1:
    the Trending Hub's, Saved's, All generations › By original) marks everything made from it with it (`madeFrom`,
    `originalFromOf`: a video beside the reel, a picture beside the picture).
- **The Studio** (`lib/studio/outputLightbox.ts`, `StudioPlay.tsx`):
  - a Character swap try's Depth map, Room only and Swap — Describe & generate's picture — are Made from the picture to
    reproduce; a video swap's Depth map and Swap from the Keyframe, its Cut-out from the Swap (the Video stays the reel's
    pair, SB1); a carousel's slides from her picture;
  - a plain try is Made from what it was sent for every try read so far, and the try the lightbox walks onto (← →) is read
    the same way (`getRun`, once); its original is `originalIndexOf` — a Trending picture or reel first (its origin, its
    file, "from Trending"), else the first that is not one of her references, of the output's kind.
- Only the video swap opens on the pair (what its page shows, SB1). Everything else opens single, with the Side by side
  button and c; the choice holds while ← → walk (SB1's rule), so a whole page can be looked through side by side.
- Not changed: History and a run's page (their tiles do not carry what each output was sent) still open without Made from.

**Guards** — `feed:ui-golden` (m2) SB2: runFromOf, fromOfRun's words, runMediaOf, sourcesOf for a Character swap (with and
without its run), a Studio edit (the Trending picture second), MAGI-2, a Carousel slide (her picture, not the face), a
video swap (its Clip, no second row), an original already listed, feedItemsOf / withRunFrom, the wiring, compareSourceOf's
order — **(wd) repinned**: the runs read's started_by checks read `useFeedRuns.ts` (moved from FeedNext.tsx), and a stored
entry needs `from` too. 320/320 · `studio:play-golden` SB2 (swap, Describe, video swap, carousel, originalIndexOf, a plain
try's marked original, the Studio's wiring) — **SB1 repinned**: the video swap's other steps are Made from the Keyframe /
the Swap (were: nothing), still not pairs. 125/125.

**Checked** — the real Lightbox (esbuild + Playwright) over four rows built as the Feed builds them: a Character swap opens
single with the button, c → Original (the picture to reproduce) | Output; walking on, a Studio Seedream edit stays side by
side against the Trending picture it was sent second, a Carousel slide against her picture, a MAGI-2 video against its
reel; dark; 390: the action bar's Side by side → the pair, ✓. 0 console errors besides the harness's missing image
resizer and stills. Shots: `/mnt/project-files/lightbox-pair/sb2-*.png`.
