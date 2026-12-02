# 2026-12-02 · A carousel try shows its steps; one prompt can be changed and made again (CB5a)

**Ask.** The owner (Bartolic, 2026-12-02 01:05Z): "it should show the steps … the same way they show with the template,
with the other engine … It shows the method. … Are we right now able to change any of the steps manually?" Then, after
trying the Carousel live (02:20Z): "I can't see the process, can't know what the reference was even used, if it was used
correctly … I think we don't even have the bust photo, or maybe we do, but it doesn't show on the left that it's being
used. For the grid, at least." Earlier (00:11Z, CB3): "less text more visual" — the pictures stay leading.

## What changed

**The steps column** (every carousel try — running, done, failed): beside CB3's grid (now 3 across at 1440 so the
pictures stay big), Character swap's step rows (`swap.css .cs-*`): "n steps" and the total, then one row per step, in
run order, one plain line each (the model, the count, the price from the run's rows; "≈" where only the estimate is
known), a dot while running / when it failed:
**To reproduce** (her picture) · **Meta prompt** (Gemini 3.8 Flash) · **Prompts** (one per slide, a script, free) ·
**Slides** (Nano Banana 2 · n · 1K) — and on a run with grids · **Grid meta prompt** (Gemini) · **Grid** (Nano Banana
2 · 4K) · **Cut into 4** (free). A Grid-alone run has the first and the last three. **Slides** is the grid (the default).
On a phone the steps sit under the grid, folded to one "Steps · 7 · $0.29" row that opens.

**A step on the stage** (MP1's look: numbered blocks, each a head with one plain line, the words 14/1.6, whole — never
cut). Everything is **read from the run as stored**: the step rows' `inputs` (what each call was sent) and `outputs`;
before a call is claimed, the script step that built it stands in (the reading's parts, the plan's prompts) — never
rebuilt from today's code. Each picture sent is named by matching it to the run's own pictures: **Her picture**, **Her
face**, **Her bust · grey**; numbered in the order sent; a tap → THE lightbox (LB1) over that block's pictures.
- *Meta prompt* / *Grid meta prompt*: 1 **Sent** (her picture, 1536 px on its long side) · 2 **Meta prompt** (the whole
  text Gemini was asked, word count, Copy) · 3 **Answer** in plain words — the shot, framing, her face, what she holds,
  what must stay, and per position the sentence it wrote ("Now 1" … "Pro 2"; an own template position by its name); the
  grid's: the shot, the place, framing, what must stay, the four shots by panel. "Show the raw answer" folds the JSON.
- *Prompts*: per slide, its tile, its name and sentence, **Sent** (the pictures that edit got) and its whole prompt,
  editable in place (the changed words marked). Then each grid: its 4K tile, its three pictures, its prompt.
- *Grid*: 1 **Sent** (her picture, her face, her bust · grey) · 2 **Prompt** (editable) · 3 **The 4K grid** — the
  original file as it came (not a preview), a tap → the lightbox.
- *Cut into 4*: each grid's four slides; *To reproduce*: her picture at its own shape.

**Change one prompt and make it again.** A prompt changed → **Put it back** · **Make this slide again ≈ $0.028** (or
**Make this grid again ≈ $0.056**). Nothing is spent until that press. The press = ONE small run of its own through
run-definition (no new paid path): a slide — one Nano Banana 2 edit, the `edit` step's keys in their order (model,
prompt, images, 1k, 3:4, seed −1, top_p, temperature, thinking_level, enable_web_search, characterId), the pictures that
slide was sent (read from its step input); a grid — one 4K call + the free `split` media step. Stamped
`params.studio = { v: 1, page: "carousel-step", model: "custom:carousel", prompt: "", carousel: { of: <run>, slide: i |
grid: g } }`. The try reads its run's remakes back (the person's runs with that stamp, each one's view polled while it
runs): **the newest made take is in the slide's place** — in the grid, the lightbox and the zip; a remake being made
shows as being made in place; one that failed leaves the newest made one. A place made again carries **"↻ n"** (its takes,
the first included); a tap lists them (Take 1 · The first, Take 2 · Made again …) and the one picked goes in the
carousel (kept per try in this browser). Remakes are never tries of their own: the strip's read leaves their page out
and `triesOfRows` drops any stamp with `carousel.of`; `isCarouselRun` says no to them. Again still puts her picture and
the positions back in the bar (it carries no slides).

**The bar** (`CarouselBar.tsx`'s references groups only): the Grid on → a group **"Her bust · for the Grid"** with her
grey bust picture (`bustOf`; "sent with every grid"; a click: bigger); she has none → the slot spans the row and says
"No grey bust picture — the Grid can't run". The Grid off → not shown.

**Read again** (a Gemini step re-asked): not in this slice.

## How
`src/lib/studio/carouselSteps.ts` (new, pure): `carouselStepsOf` (the steps, what each call was sent, the cut, the
total), `labelPics`, `slidesReadingWords` / `gridReadingWords`, `remakeBody` + `slideRemakeDefinition` /
`gridRemakeDefinition`, `remakeOf`, `takesOf`, `takeInPlace`, `slidesInPlace`. `play/carousel/CarouselSteps.tsx` (new:
`StepsColumn`, `AskStage`, `PromptRow`, `EditText`, `SentPics`, `TakesMark`), `play/carousel/useRemakes.ts` (new: the
remakes read back, the press, the picks), `CarouselTry.tsx` (the column, the stages, the slides in place),
`carousel.css` (the CB5a block), `CarouselBar.tsx` (the bust group), `useStudioRuns.ts` (`triesOfRows`),
`carouselEngine.ts` (`isCarouselRun` leaves remakes out), `outputLightbox.ts` (`carouselStepItems`), `StudioPlay.tsx`
(the carousel try hands its lightbox items over: `carLb`). No migration; `lib/wan/**`, `lib/carousel/prompts.ts` and
the run's words untouched.

## Gates
`tsc` 0 · lint 0 errors on the touched files · `wan:golden` 7/7 (+ 7/7 upload orders) · `character-swap:golden` 279/279 (+20 CB5a: the steps
of a pose-only run and a grid run, the lines and prices, what Gemini was sent, a slide's prompt and pictures as sent,
the plain-words readings, the Grid alone, no bust, the remake bodies (keys in order, 1k / 4k, 3:4, the split), the stamp
reader, the takes and the newest made wins / a pick / being made / a failed newest, remakes hidden from the strip) ·
`studio:play-golden` 102/102 (repin: LB1's count of `onZoom={zoomOut}` 4 → 3 — the carousel try hands its items over,
pinned) · `character-swap-video:golden` 187/187 · `carousel:bulk-golden` 75/75 · `carousel:grid-golden` green ·
`carousel:templates-golden` 53/53 · `mcp:carousel-golden` 117/117 · `workflows:routes-golden` 230/230 ·
`system-runs:golden` 25/25 · `studio:source-golden` 49/49 · `studio:keep-golden` 37/37 · `history:ui-golden` 98/98 ·
`npm run build` clean (no Turbopack warnings block).

**Walk** (Playwright, fake Supabase; Generate, Make again, Again, Cancel never pressed; every non-GET to the workflows
routes refused by the walk): 1440 light + dark and 390, 0 console errors, no sideways scroll. Screenshots:
`/mnt/project-files/character-swap-build/carousel-steps/`.
