# 2026-12-01 — BK1 · Character swap in bulk (both Studios); Blueprints removed

**Ask.** The owner: "we should be able to remove blueprint entirely and just use that engine but in like bulk mode, we
have enough space to do that, we can just drop from the trending more videos and then it runs the char swap on all and
we also have the pleasure to kinda work on every step or not if we want to" · "also same goes for char swap in image
studio, it should also be a bulk mode for that". Speed first.

**Decisions.**
- **Video Studio, Character swap** (`custom:character-swap-video`): the reel place takes several reels. Every drop,
  +, Trending's "Put N in the bar" or Saved ADDS one (a reel already in is not added twice). Each reel is its own tile
  (Reel ▶ length, ×) in the 4-across panel: the reels, then a dashed "Drop more reels" tile with the count ("3 reels"),
  then her face, bust and body. **At most 20 at once** (`SWAP_BULK_MAX`): one more is refused with a toast; a "Put N"
  that overflows lands the first ones that fit and says so (`BarPlace.room`, used by `landAll`).
- **Generate = one run of the same system workflow per reel per try** (POST `/api/studio/swap/video`, the same body as
  one reel's press; reel-major, so a reel's tries sit together). Each run is its own try in the strip with its step view
  and buttons, as before. "Stop at the swap to check" applies to every run. The button says how many and what it
  costs: "Generate 6 ≈ $x" (the per-reel prices summed × tries; while sending, "Sending 3/6"). A refused press (no key,
  no money, a server no) stops the rest and drops its try.
- **Continue all (n) ≈ $x**: the strip's header shows one black button when tries wait at the swap; it continues each
  (`continueRun`, one by one); a 428 opens the Atlas key dialog; "N not continued" if some fail.
- **Image Studio, Character swap** (`custom:character-swap`): the same with pictures (carousel slides, uploads, Saved,
  frames). **One run per picture, its takes = Tries** (as one picture's press today: its prompt and depth read once per
  picture); the size "like the picture" is each picture's own; the price is summed; "Generate 8" = 4 pictures × 2.
- **The strip pages back**: "Show older" at the strip's end reads the next 40 runs before the oldest read (keyset on
  `created_at`); a run opened by `?open=<run>` is put in the strip and selected even when older than the first page.
- **Blueprints removed**: the page, its strip entry, the batch routes (`/api/blueprints/batches/**`, `startBatchRoute`),
  `lib/blueprintMode/` (nothing in the Studio used it), `KeyframeTool.tsx`, `bpage.css`, `useBlueprints.ts`,
  `continueItems` / `rerunItems`. `/blueprints` is a 307 to `/studio/videos?engine=character-swap` (its `reels` / `for`
  carried over), which opens the Video Studio on Character swap with those reels in the place. Trending's and Saved's
  Select button is now **"Open in Character swap"** (`swapHandoffHref`). Kept, shared with the Studio: `bits.tsx`,
  `FramePicker`, `PromptBox`, `useTries`, `blueprints.css`, `lib/blueprints/**`, `/api/blueprints/frame`. Old
  "batch" runs still read in History and the Feed; their row's button is "Open in Studio" (`?open=`).
- **Not changed**: a tap on a try still puts that try's inputs back (UR2), so after a bulk press a tap replaces the bar's
  reels with that one reel (owner decision pending). `src/lib/wan/**` untouched. Expressions (main's 73c007f) go with
  every reel.

**Files.** `lib/characterSwap/video.ts` (`bulkVideoUsd`, `videoPressBodies`, `continueAllOf`, `reelsOf`,
`swapHandoffHref`, `handedReels`), `lib/studio/characterSwap.ts` (`SWAP_BULK_MAX`, `swapPlaces`, `bulkSwapUsd`,
`swapPressBodies`, `generateWords`, `countOf`, `bulkFull`), `lib/studio/source.ts` (`room`), `play/source/useBar.tsx`
(`landAll` respects room), `play/swapVideo/{useSwapVideo.ts,SwapVideoBar.tsx,swapVideo.css}`,
`play/swap/{useSwapPress.ts,SwapBar.tsx,SwapPics.tsx}`, `play/composer/{PicsPanel.tsx,composer.css}` (the add tile:
count, drop target), `play/{StudioPlay.tsx,useStudioRuns.ts,play.css}`, `app/(app)/blueprints/page.tsx` (redirect),
`shell/dest.ts`, `trending/TrendingPage.tsx`, `saved/SavedPage.tsx`, `studio/fromRow.ts`,
`api/workflows/_lib/handlers.ts`, `lib/workflows/cancel.ts`; removed: see above; `package.json` (no
`blueprint-mode:golden`).

**Gates.** tsc 0 · eslint 0 errors · wan:golden 7/7 · character-swap 208/208 (14 bulk checks) · character-swap-video
142/142 (24 bulk checks) · system-runs 25/25 · studio-play 91/91 · studio:source · studio:keep · blueprints 34/34 ·
shell 147/147 · draw 28/28 · trending-ui 278/278 · saved 203/203 · history:ui 98/98 · models-page (14 catalog failures,
the same on main) · `npm run build` clean. Walk (fake Supabase, every press answered by the walk, nothing paid): 1440
light + dark, 390; 0 console errors.

**Migration.** None.

**Follow-up (12-01 ~14:55Z).** While the Character swap bar holds several reels or pictures, a tap on a try only shows it:
the bar keeps them all (checking tries one by one after a bulk press would otherwise empty the bar). With one or none, a
tap puts the try's inputs back as UR2 says. `bulkBar` in StudioPlay; golden check K in character-swap-video (143).
