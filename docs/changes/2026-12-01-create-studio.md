# CS1 · Create · Studio: one Studio for pictures and videos (2026-12-01)

Bartolic (owner): "ok we can implement that", on the designer's handoff `design/2026-12-01-creation-brief/handoff/studio/`
(README + screens + `lab.css`, rounds 4b–9). Slice 1 of three; built in the cloud, PR on a branch, not merged without
Bartolic's go.

**The page** (`/studio/images`, `/studio/videos`; `/studio` opens the kind used last, unchanged). Image | Video switch on
the title row. Above: your results, Feed's own grid and lightbox (filtered to this kind's Studio runs; the lightbox's first
button is "Use these inputs"). Docked at the bottom, a glass box 24 px from the sides and 16 px from the foot:
- **Pictures grid** — 72×128 cells (9:16), as many columns as fit, two rows then it scrolls. Each tile: a tick (used or
  not; unticked stays, dimmed, without a number), × on hover, drag to reorder, click to see it big. The numbers are
  places among the ticked tiles per kind — `img1`, `img2`…, `vid1`… — and follow a drag live. In: drop files, drag a
  result from the feed or the lightbox, or the + cell (the library sheet: Characters first).
- **Prompt** — tags show as chips (a thumb + `@img2`); typing `@` opens the pictures menu (← → Enter, "+ Add a picture").
  A tag no ticked picture answers turns red and Generate says which. The box grows to about half the window, then scrolls.
- **Model column** — the engine picker, the model's shown settings as compact rows (Shape: the three most-used shapes and
  "+N"; Quality; Duration…; How many for pictures), Generate with its price (⌘↵).
- "Use these inputs" fills the composer from a result (model, pictures, prompt, settings); "Back to your draft" undoes it once.

**Tags at send time** (`src/lib/studio/tags.ts`, pure): the draft and the run's stamp keep `@imgN` / `@vidN`; Generate
writes each the model's way — Qwen `<imageN>`, Grok Imagine Image `<IMAGE_{N-1}>`, Seedream "Image N", Nano Banana and GPT
Image "image N", video models (Wan, Seedance) `@ImageN` / `@VideoN`, any other picture model "image N". An older draft's
`@Image1` / `@Video1` reads as `@img1` / `@vid1`. Wan prompt wording (`src/lib/wan/**`) untouched.

**Create menu** = Studio · Edit · Carousel · Blueprints (one list; SP1's Image / Video parts are gone). Playground stays its
own top tab.

**Files.** New `src/components/studio/create/` — `StudioRoute.tsx` (server: the catalog's video models, trash), `CreateStudio.tsx`
(the page), `useComposer.ts` (the draft, pictures, settings, price, Generate, "Use these inputs"), `PicGrid.tsx`,
`TagPrompt.tsx`, `create.css`; `src/lib/studio/tags.ts`. Changed: `FeedNext` / `FeedGrid` (a `studio` prop: filter, head,
drag out), the lightbox (`studio.onUse`), `ShapePicker` (`compact`), `PickSheet` (tab order), `shell/dest.ts` + `Strip` +
`TabBar`. Removed: `studio/play/StudioPlay.tsx`, `usePromptGrow.ts` (the A4 layout this replaces). Runs, stamps
(`params.studio`), templates, the engine picker, the settings rules (ST1, SZ1b, DU1, FM1/2, AR2) are reused as they are.

**Next slices.** 2 — the helper box: Prompt (Neon on OpenRouter writes the prompt from the pictures) + the Templates
dialog. 3 — Keyframe, Cut-out, Depth. PR #80 (Reels, Tutorials) does not overlap; its "Character swap" meta-prompt step is
superseded by slice 2.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · shell-ui (repinned: Create's items, the Studio entry), feed-ui
(repinned: the grid line), studio-play (+8 tag checks), history-ui, edit · build · a walk at 1440 light + dark and 390 on
sample data (the cloud has no production access), never Generate.

**Migration?** None.
