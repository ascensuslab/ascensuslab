# 2026-12-01 — CSW4 · Character swap in the Video Studio (slice 4)

**Ask.** The Character swap handoff (`/mnt/project-files/character-swap-handoff/`, README 5 with screens 05 and 09, the
Video Studio lines of README 3, the video tiles of README 8, the running / failed rules of README 9): Character swap
becomes the Video Studio's engine — "Her, in your reel". One press: keyframe → swap → cut-out → (stop to check) → motion
prompt → Wan 3.0 Prime.

**Decisions.**
- **Its own engine id** `custom:character-swap-video` (`lib/characterSwap/video.ts`, pure), beside the picture's
  `custom:character-swap`; the menu's video row is now pickable ("≈ $1.60 an 11 s reel"); its pane lists Keyframe (Neon)
  ≈ $0.05 · Swap ≈ $0.11 · Cut-out $0.02 · Motion prompt (Neon) ≈ $0.05 · Video (Wan 3.0 Prime) "$0.126 a second at
  720p, $0.061 at 480p", the menu's look unchanged (`engineCustom.tsx`; a pane row no longer shrinks when the pane
  scrolls — one rule in `enginePicker.css`).
- **One run per try, one recipe** `character-swap-video` (`lib/characterSwap/videoDefinition.ts` + `lib/recipes/
  characterSwapVideo.ts`) made of the reel recipe's own pieces and words (`lib/reels/*`: the trim, Neon's scene pick and
  `sceneCheck`, the keyframe, the box clip, Depth Anything, `neonDescribe` / `paragraphOf` / `swapPrompt`, Seedream 5.5
  Edit at 1152×2048, the cut-out, `NEON_MOTION` / `motionCheck`, the video prompt) — no new prompt wording;
  `src/lib/wan/**` and the reels golden (91/91) untouched. Order: keyframe → swap (its four steps) → cut-out → **the gate**
  (`stop_after: "cutout"`, the engine's own pause) → motion prompt → Wan 3.0 Prime (refs: the cut-out, her face, her
  expressions, the clip; 9:16, sound on, the clip's length). The tick box sends `stopAfter: "cutout"`; unticked runs
  straight through.
- **Nothing paid twice**: every step can be given back as an input (`scene`, `keyframe`, `paragraph`, `prompt`, `swap`,
  `cutout`, `motion`); a given step is skipped and what follows runs. A change in a try makes a **new** try (a new run)
  with what was paid given back; **Make the video** on a stopped try **continues its run** (`continueRun`), unless the
  quality was changed there (then a new run from the cut-out). `videoNext` (pure) words the Next row and its price:
  a new keyframe → "Swap again ≈ $0.13"; a change inside the swap → "Swap again $0.074" (+ the video once made);
  "Cut out again"; a new motion prompt or quality on a made video → "Make the video again"; failed → "Try it again".
- **Prices** are the README 10 sums (`VIDEO_PRICES`): ticked = keyframe + swap + cut-out = $0.176 → **≈ $0.18** (screen 05
  draws $0.17, rounded down; the sum is shown); unticked = the whole reel (Wan priced on the clip's length, at most 14 s).
  No reel → Generate off, no price. Tries 2 / 4 = N runs.
- **The tick** "Stop at the swap to check" is ticked by default and kept per person (localStorage
  `studio-play:v1:video:swap-stop:<actor>`).
- **The bar's reel place** registers with CSW2's contract: `useBarPlace({ id: "swap-reel", order: 0, accepts:
  reelAccepts(SWAP_VIDEO_REFUSAL), put, maxSeconds: 14 })` (14 = the recipe's own trim; a longer reel lands as its first
  14 s). A picture is refused with "Character swap makes a video from a reel". Her three are replaceable for this bar
  only, as the picture swap's. The hook also exposes `accepts` / `receive(item)`. A done video try drags into the bar as
  a reel.
- **Keep** (README 5, open question 10): a mark on the run's own Studio stamp — `params.studio.swapVideo.kept = { at, by:
  null }`, `POST /api/studio/swap/video/keep { id, kept? }` (session auth, the account's done runs only). The tile and the
  Keep button show the green dot. Nothing else happens yet. `by` stays null: the person is written only at the actor
  sites (`team:golden` I).
- **Midjourney V8.2** as the other cut-out (`midjourney/v8.2/remove-background`, $0.086, the reply's `image`) — assumed
  from the catalog; Bria RMBG 2.0 is the default.
- **Expressions** are required (the reel recipe sends them to Wan); a character without one is refused before anything runs.
- **The tools**: "Open in Keyframe" / "Open in Cut-out" open the tool when the tools' slice has made it ready; until then a
  toast says it is not on this page yet.
- **Failed** (README 9): only the step that failed is red with its reason; the rows after it stay waiting. A run that
  failed with no step marked gives its reason to the first row not done.

**Files.** New: `lib/characterSwap/{video.ts,videoDefinition.ts,videoKeep.ts}`, `lib/recipes/characterSwapVideo.ts`
(+ `recipes/index.ts`), `app/api/studio/swap/video/route.ts`, `app/api/studio/swap/video/keep/route.ts`,
`components/studio/play/swapVideo/{useSwapVideo.ts,SwapVideoBar.tsx,SwapVideoTry.tsx,swapVideo.css}`,
`scripts/character-swap-video-golden.mts` (`npm run character-swap-video:golden`). Wiring: `StudioPlay.tsx`,
`EnginePicker.tsx`, `engineCustom.tsx`, `enginePicker.css` (one rule), `swap/SwapTry.tsx` (exports `Words`, `StagePic`,
`StepRow`), `studio/videos/page.tsx` (the two stylesheets), `activityWords.ts`; `workflows-parity-golden.mts` leaves the
new system recipe out like the picture one.

**Gates.** tsc 0 · lint 0 errors (old warnings only) · wan golden 7/7 · character-swap-video 121/121 (new) · reels 91/91
(unchanged) · character-swap 80/80 · studio-source 38/38 · studio-play 91/91 · workflows builtins 320/320 · parity
536/536 (repinned: the new recipe left out) · nodes 287/287 · catalog 55/55 · presets 131/131 · worker 82/82 · routes
237/237 · team 300 (E and M older) · workflows golden stops at the trash store's `rpc` (older) · studio-ui needs
`design/` (not in this clone) · `npm run build`. Walk: the dev server against a fake Supabase with five sample runs
(failed, done + kept, stopped at the swap, done, running) and stand-in media; 1440 light + dark and 390, 0 console
errors, no paid button pressed (the walk's route blocks every paid POST; none was sent) —
`/mnt/project-files/character-swap-build/slice4/`.

**Migration?** None.
