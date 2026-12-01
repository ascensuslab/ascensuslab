# 2026-12-01 — CSW1 · Character swap in the old Studio (slice 1: the Image Studio)

**Ask.** The Character swap handoff (`/mnt/project-files/character-swap-handoff/`, README 1, 3, 4, 8, 9, 10; CHANGES 1–5):
Character swap as an engine of the Image Studio — one press = Neon's paragraph + Depth Anything V2's depth map, then
Seedream 5.5 Edit per try with [depth, face, bust, body] — every step kept in the try, a changed step swapped again
for $0.054. The bar loses its numbered headings and the line under the prompt. Mid-slice, Bartolic on the Engine menu:
"the engine visual should stay the same as here … it looks better than whats in the designer version" — so the menu
keeps today's look and only gains Custom and Tools.

**Decisions.**
- **A system workflow, not a saved one.** `lib/characterSwap/definition.ts` (version 1, validated against the real node
  registry by `lib/workflows/system.ts`, which the reel's outline now uses too) and its recipe `lib/recipes/characterSwap.ts`
  (registered as `character-swap`). `POST /api/studio/swap` = the session gate, then THE ORDER of the run route on it
  (`handlers.ts runSystemRoute`: values checked, quote, 428 without an Atlas or OpenRouter key, run created, task woken),
  stamped `params.source "studio"` + `params.studio` (the Studio stamp + `swap: { tries, from?, reused? }`).
- **Depth, then Neon, not at once.** The runtime never waits inside `Promise.all`; the two run one after the other
  (≈ 10 s more). Neon and depth run once per press; the swaps are one map step, one per try (`onError: skip`).
- **One run per press; a try per take.** The strip shows a run of N tries as N tiles (`<run>#<take>`); a try is read
  from its run's steps (`swap/useSwapViews.ts`, every 4 s while it runs).
- **Swap again / Try it again = a new run** with what it reuses as inputs (`depth`, `paragraph`, `prompt`): those steps
  are skipped, nothing is paid twice; the try it came from stays. Depth "Again" = the depth map runs again in that run.
  **Write again** = a one-step Neon run (stamped `page: "swap-step"`, outside Your tries) whose words go in the draft.
- **Her three** = her ★ face (Seedream's pick) + her first two body pictures (★ first), as the reel does. **Her look**:
  no character stores one yet, so Neon and the prompt use the recipe's look (Aria's) for everyone — see "open".
- **Engine menu**: Custom (Character swap, the app's mark on a black tile) on top; Tools (Keyframe, Cut-out, Depth map,
  Prompt (Neon)) listed with their prices and a "Soon" chip (not pickable: the tools are the next slice); Character
  swap's detail in the right pane (header, Yours → Her from the carousel tutorial, "One press runs", the line). In the
  Video Studio Character swap is listed, "Soon".
- **The bar**: no numbered headings (aria-labels kept), blocks 16 apart; the prompt's placeholder "Write the prompt.
  Type @ to tag a picture." and no @ line (PromptBox `hint` / `placeholder`); Your tries 172 high (header 42, the
  template filter in it). Character swap's bar: the 9:16 place + her three, Settings folded (Quality lists only the classes
  Seedream's own size options offer — 1K · 2K in the walk — and Shape), Tries 1 · 2 · 4, Generate ≈ $0.11 / $0.16 / $0.27.
- **Not in this slice** (README 2 and later): the right side's sources (a click on the empty place opens the Add sheet;
  a click on her pictures does not swap one yet), the Template menu on Neon's paragraph and the prompt, the small picker
  on a "Sent with it" picture, dropping your own depth map, the plain-model composer grid, the tools, the video recipe.

**Files.** `lib/characterSwap/definition.ts`, `lib/recipes/characterSwap.ts` (+ `recipes/index.ts`), `lib/workflows/system.ts`,
`lib/reels/workflow.ts`, `app/api/studio/swap/route.ts`, `app/api/workflows/_lib/handlers.ts` (`runSystemRoute`),
`lib/studio/characterSwap.ts` (pure: prices, sizes, her three, the request, a run read as a try, a changed step),
`lib/activityWords.ts`; `components/studio/play/`: `StudioPlay.tsx`, `EnginePicker.tsx` + `engineCustom.tsx`,
`swap/{SwapBar,SwapTry,useSwapPress,useSwapViews}.ts(x)` + `swap/swap.css`, `toolIcons.tsx` + `calls.ts` (from `8fbb355`),
`CharacterMenu.tsx` (`ref` opens it), `useStudioRuns.ts` (`takes`), `play.css`, `enginePicker.css`;
`components/blueprints/PromptBox.tsx`; `scripts/character-swap-golden.mts` (`npm run character-swap:golden`).

**Gates.** tsc 0 · lint 0 errors (46 old warnings) · wan golden 7/7 · character-swap 80/80 (new) · reels 91/91 ·
studio-play 91/91 · shell 147/147 · blueprints 34/34 · edit 25/25 · workflows-routes 237/237 · workflows-parity 536/536
(repinned: the built-in count leaves `character-swap` out, as it leaves `reel`) · team 300 (+1: the route's Activity
words; the 2 failures are older) · hardening 129/130 and studio-ui SR1 (both older) · `npm run build` clean. Walk: the
dev server against a fake Supabase and sample runs (stand-in pictures cut from the Nov 30 sheets, Neon's real
paragraphs), 1440 light + dark and 390, 0 console errors, Generate / Swap again / Write again never pressed —
`/mnt/project-files/character-swap-build/slice1/`.

**Open (Bartolic).** Her look per character (today: Aria's for everyone) — where it lives (the character's settings?)
and who writes it. Quality 4K: shown only when Seedream 5.5 Edit's size options hold a 4K size (the walk's read had none).

**Migration?** None.
