# RP1 · Reels: the reel recipe on one page for the managers (2026-11-30, Daniel's agent)

**Ask (Bartolic, 11:24Z):** *"we cant let them be navigating the site with 5 different tabs, playgorund img studio video
studio idk neon subscription like... nO everything needs to be in one place easy to use"*. Then (11:26Z): the manager's
one judgement is whether the Seedream swap looks good, *"in that cae he must also be able to swithc clothes only if he
wants to"*. The rules kept: one swap take, three Neon calls a reel, a person checks every cut-out before Wan, the price
before anything paid.

**The page** `/reels` (Create › Video: Video Studio · **Reels** · Blueprints). One column:
1. **New reels** — the character (top right), her four reel pictures (Face · Expressions · Bust · Body; set once per
   character, kept as a `workflow_presets` row `reels:setup`; until then her last reel batch's pictures, "from her last
   reels"), her look in words (optional; empty = Aria's), the reels from a Saved folder → **Make N cut-outs · price**:
   one batch of the reel workflow (a child per reel, 8 at a time, one take, paused after the cut-out). The reels are put
   on our storage first (`reelClip`, free); a reel that can't be is left out and named.
2. **A batch** — its line ("2 to check · 12 OK · 1 video"), filter chips, one card a reel: the reel's frame | the swap |
   the cut-out (on a checker). **OK** / **Skip** / Undo, and **Change outfit**: words and/or an outfit picture → a new
   Seedream 5.5 swap on the reel's own depth map, face and body pictures with the reel's own swap prompt + one outfit
   sentence (a real generation, never painted on), then a new Bria cut-out ("reel-outfit", its own run, ≈ 5¢). The
   person picks First or an outfit on the card.
3. **Videos** — in the batch's header: 480p / 720p (720p by default; 480p asks first, the LR1 words) → **Make N videos
   · price** (Wan 3.0 Prime, the clips' seconds × the price a second). The OK'd reels continue (the outfit kept is put
   into the run's `picked` / `cutout` step outputs first — the reel's own stays as `first`); the skipped ones are closed.
   The videos play on their cards.

Managers use the team's keys (no Neon subscription of their own); the member cap applies to every start.
History: a Reels batch paused at its cut-outs reads "Paused at the cut-outs · check them on Reels" (every other paused
run keeps "Paused · waiting for the agent").

**Files.** New: `src/app/(app)/reels/page.tsx`, `src/components/reels/{ReelsPage.tsx,reels.css}`,
`src/lib/reels/{pageModel,server,estimate,outfit}.ts`, `src/lib/recipes/reelOutfit.ts`, `src/app/api/reels/**` (GET
`/api/reels`, PUT `setup`, POST `start`, `check`, `outfit`, `videos`). Changed: `handlers.ts` (`startSystemRun`: a
system workflow started through THE ORDER; `RunStartMeta` gains `itemMeta`, `capAtStop` — the estimate and the member
cap counted up to `stopAfter` — and `params`), `lib/reels/workflow.ts` (+ `reelOutfitWorkflow`), `lib/recipes/index.ts`,
`components/shell/dest.ts` (the tab), `components/history/{historyModel,useHistoryRuns}.ts` (the paused words),
`lib/activityWords.ts` (the five routes' words), `scripts/reels-run.mts` (`upTo` moved to `estimate.ts`).
No migration. No wording in `src/lib/wan/**` changed; the reel swap prompt is untouched (the outfit sentence is new
wording, only on a Change outfit).

**Prices shown** come from the workflow's own estimate: ≈ 14¢ a reel up to the cut-out (the measured spend on the 85
cut-outs was ≈ 17¢: Neon's reasoning tokens run above the estimate), ≈ 5¢ an outfit, Wan $0.0612/s at 480p and
$0.126/s at 720p.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · reels:golden 109/109 (+ R: the page model, prices, outfit prompt,
hand-off) · history:ui-golden 99/99 (+ A16c) · shell-ui 147/147 and models-page (repinned: the Reels tab) · parity
536/536 (repinned: "reel-outfit" has no built-in) · builtins 320 · team (the five routes have words) · blueprints,
hub, saved, mcp-read, mcp-saved, trending-copy green · build clean. Still red, not from this slice: models-page's
catalog counts (884 vs 883) and ratio order, team's E "Saved by" and M EM4. The walk: the page rendered with sample
data at 1440 light + dark and 390, 0 console errors, the 480p ask, Change outfit; a logged-in walk needs the Mac (no
production access from the cloud), never pressing a paid button.
