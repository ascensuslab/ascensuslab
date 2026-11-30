# The Studio (round 10 — slice ST1, 2026-10-17; Carousel mode — slice ST2; Image mode — slice ST3, the same day)

Daniel: "What we really want is a simple solution where you just have the Studio and you can do it manually." One thing at
a time, by hand, everything visible before anything is paid. The spec is the designer's round 10:
`design/handoff-studio-2026-10-17/` (README, CHANGES.md — every value and string). Daniel picked direction A (three panes)
and "next to Feed". Brief, notes and patch: `opus5-changes/2026-10-17-studio/st1/`.

**Round 11 (2026-10-31, `docs/changes/2026-10-31-studio-round-11.md`):** the Studio opens on a **front door** with four
tiles — Wan 3.0 · Seedance 2.5 · Image · Carousel — and each mode is its own screen at `/studio/<mode>`; the mode switch
and the Model section are gone (the mode IS the model). The spec is the designer's round 11
(`design/2026-10-31-saturday-studio-brief/handoff/studio-round-11/`); round 10's still stands where round 11 is silent.

**The model's name (WL1, 2026-11-04 — `docs/changes/2026-11-04-wan-prime-label-wl1.md`):** the Video tile, the mode's title and every Studio line say **Wan 3.0 Prime** — the model the Video mode has run since 2026-10-07 (`alibaba/wan-3.0-prime/reference-to-video`, unchanged); the path `/studio/wan`, the `wan` keys and the draft keys unchanged.

## Where it sits
- The strip (NV1, 2026-11-05 — the contract at the top of `src/components/shell/dest.ts`): four top tabs with marks — Feed ·
  **Create** (**Studio** · Playground · Workflows) · Media (Characters · Saved · Library · History) · Trending Hub; on the
  Studio the Create tab reads "Create · Studio" (lit) and its menu opens on hover / click (round 11 §1.1's flat Feed · Studio
  · Playground · … · Workflows before it; the Agent tab gone — R2). Phone tab bar: Feed · Create · Media · Trending Hub — a
  tap on Create opens a sheet with Studio · Playground · Workflows (the Studio lights Create; was Feed · Workflows ·
  **Studio** · History · Characters). AccountMenu's Connect → `/settings#connect` (ST1, 2026-11-05; `/credits#connect` before).
- **The addresses (round 11, SR1):** `/studio` = the front door · `/studio/wan?reel={trending id}&for={character id}` ·
  `/studio/wan?reels={id,id,…}&for=&src=trending|saved` (the bulk — two or more reels; one reel = the single screen;
  `&open=3` = reel 3 opened on the single screen — SR4) · `/studio/seedance` ·
  `/studio/image?photo={source}:{id}` · `/studio/carousel?photo={source}:{id}` · `?from=<row | run>` on the mode it names
  (OS1); any other `/studio/<x>` is a 404. `studioView.ts` builds them (`studioVideoHref`, `studioReelsHref`,
  `studioImageHref`, `studioCarouselHref`, `modeHref`; `fromRow.studioFromHref`). A legacy `/studio?mode=video|image|
  carousel&…` (or a hand-off with no mode — the old rule: a photo → Carousel, else Video) is replaced on the client by its
  path with the other params kept (`legacyStudioHref`; video → wan), so old links, History rows and bookmarks still work.
- The drafts are per user per mode in localStorage — `rs.studio.v1.<user>.video` (Wan 3.0 — round 10's key, kept),
  `.seedance`, `.image`, `.carousel` — `<user>` = the account's email, else its name, lower-cased. A draft holds the clip /
  photo, character, picks, outfit, note, prompt, edits, settings, the prepared run, the run on the stage, and `savedAt`
  (ms — the door's "12 min ago"); a new reel / For in the address starts a fresh draft; Start over clears it, cancels a
  paused prepared run and drops the address's hand-off. The Wan key holds a single (`kind: "single"`; none = single) or the
  bulk (`kind: "bulk"` — SR4); the one replaces the other, as Start over would.
- Trending's lightbox: `Do manually in the Studio` (outline, the sliders glyph, a hover hint) under Copy this reel… → the
  address above — it asks nothing. No For character → the Studio opens with her picker open. A trending carousel post →
  `/studio/carousel?photo=trending:{id}#{n}` — PI1 (2026-10-28): the picture you look at, n 1-based (slide 1 before; the
  first slide and a single photo now get the row too). The M1 popover and the Playground's "Do manually" layer are gone;
  `/playground/<model>?clip=&character=` redirects to `/studio/wan?reel=&for=` (next.config.ts).

## The page (code: `src/components/studio/`)
- **The front door** (round 11 §2 — `door/StudioDoor.tsx`, the pure words and rules `door/doorView.ts`; `app/(app)/studio/
  page.tsx`): `Studio` + its line; four tiles (4 × 1fr, 280 high, a 9:16 still 158 wide — `public/studio/door/<mode>.webp`,
  made by `scripts/studio-door-pictures.mts`, Daniel swaps them by name; Seedance's takes line reads `Up to 30 s` until its
  template exists; Carousel's 4 slide dots) → `/studio/<mode>` with nothing loaded; **Continue** (columns 1–2): one row per
  mode whose draft is not empty, newest first by `savedAt` — `Wan 3.0 · From Trending · @lena.moves` / `for Elena/Valentine
  · prepared, not run` / `12 min ago`, the clip's poster or the photo; the bulk `Wan 3.0 · Bulk · 7 reels from Trending` /
  `for Elena/Valentine · 6 prepared, 1 left out, not run` (SR4) — → that mode's screen (its draft); **Recent runs** (columns 3–4): `GET /api/workflows/runs?limit=40` → the
  runs of `builtin:video | seedance | image | carousel` (not an edit model's `image-edit`) with no `stopAfter` (a prepared run is not a run),
  newest 8, their first output's still (`fetchRunThumbs`; a video's poster), the mode by the built-in, `Running` blurred
  with a spinner (re-read every 20 s while one runs), the title `Wan 3.0 · run 7a1f · Open the run` → `/history/<run>`;
  `All in History` → `/history`. Empty states verbatim. Phone: one column of tiles, the sections stacked, runs 4 across.
- `StudioPage.tsx` one mode's screen (`app/(app)/studio/[mode]/page.tsx` hands it the path): the mode row (round 11 §1.3 —
  `‹ Studio` → the door, titled `Back to the Studio’s front door` · a divider · the mode's name as the h1 · the bulk's
  `Bulk` tag · the source line: where the clip / the photo came from, else the mode's line — Wan and Seedance `Copy a reel.
  She does what the woman in the clip does.`, Image `Put her in a photo.`, Carousel `Her version of a post.` · Start over;
  a reel opened from the bulk: `‹ Wan 3.0 Prime bulk` · `Reel 3 of 7` · its source line · ‹ ›, no Start over — SR5, below),
  then `<VideoMode model="wan"|"seedance"/>`, `<ImageMode/>` or `<CarouselMode/>`. Seedance begins its store as
  `<user>|seedance` (useStudio's `keyOf` maps it to the `.seedance` key) and mounts VideoMode only once the store holds
  that draft, so the two Video drafts never mix. Phone: no
  mode row — a pushed strip (Back → the door, the mode's name, Start over on its right) that keeps the Studio tab lit.
- `VideoMode.tsx` three flush panes (inputs 360 ∣ the prompt 540 ∣ the stage), the ambient = the clip's still.
  - **Inputs** (round 11, SR2 — "Wan 3.0's inputs" below): the clip (54 × 96, plays on hover with sound, the 2 px "goes
    in" bar, its @handle, the trim line only over the cap — SR6; Change ▾ / Pick ▾ → the clip picker: Trending (not made yet for her) · Library (clips: none
    today) · History · Upload); the character (a menu); **Wan 3.0**: her pictures as ONE grid of ticks
    (`inputs/HerPictures.tsx`), the outfit as one row (`inputs/OutfitRow.tsx`), Background and Props as two rows
    (`inputs/BackgroundPropsRows.tsx`), the Note; **Seedance 2.5** (as before round 11): a thumb row per slot (Face · Body ·
    Expressions; the selected ringed, ★ badge, `+N` → the slot menu: her pictures, Library, Upload), the Voice row (≤ 3
    MB, a data: URI), the same outfit row, its Extras toggles, the Note (→ `extra`). No Model switch: the mode is the model
    (`VideoMode`'s `model`, from the route).
  - **The prompt pane**: Prepare ≈ $0.01 / ≈ $0.05 (outline; SR6: no character count in the header); the status block
    (before: `Open the workflow` alone — with no clip `Pick a clip first. …` before it / preparing
    with the named steps / prepared "Prepared with Wan 3.0 · run 5e35 · $0.0051" + Edited · Revert (a quiet button) + the
    notes, then the second line `Open the run · Open the workflow` / typed by Simple prompt / failed / running);
    the prompt (`PromptEditor.tsx`: a contenteditable drawn from the plain text — section headings styled, @tokens as
    chips with the 14 px thumb of the picture NOW in the slot, edits marked `--m-mark` against the prepared text; copy /
    paste plain text); the settings (Wan five, Seedance three); the price line (SR6: `480p · 10 s · on your key` — the
    arithmetic is its title) and Run (black, ⌘⏎, the total); the refused blocks.
  - **The stage**: `Stage` alone until a run (SR6); the original 9:16 (the 3 px bar), her version beside it while running
    (blurred, the elapsed time) and when done (both play with sound; Open in History · Reuse · Download); no clip = the drop
    target; the session strip once a run started here (runs started this visit, newest first; a tile → that run on the
    stage — SR6: nothing before the first).
  - **Phone**: Inputs ∣ Prompt ∣ Stage tabs (a dot on Stage while a result is new / running); the 72 px action bar above
    the tab bar (Prepare outline + Run black; refused in Prepare's place); pickers as sheets; Run moves you to Stage.
- `useStudio.ts` the module store + the calls; `studioView.ts` / `prepareView.ts` the pure rules and every string.

## The wiring
- **The door's reads** (round 11, SR1): the four drafts from localStorage (after mount), `GET /api/workflows/runs?limit=40`,
  `fetchRunThumbs` (the generations stamped `params.workflow.runId`, under RLS) and the characters (`GET /api/characters`,
  her name on a Continue row). Reads only: nothing is prepared, nothing is spent. A tile, a Continue row and a run are
  plain links; a legacy address is a `router.replace` on the client.
- **The clip**: `POST /api/studio/clip { reel_id }` → our stored copy (the store's shared copy, else the per-user copy).
- **Prepare**: `POST /api/studio/prepare` (src/lib/studio/prepare.ts — M1's, moved): ONE run of `builtin:video` /
  `builtin:seedance` with `stopAfter` = the step before the model step (Wan `prompt`, Seedance `settings`), the run id the
  page's own, note "Prepared in the Studio"; a clip over the cap is trimmed to its first 14 / 30 s (a copy). It waits ≤
  120 s (202 → `GET ?run=` every 3 s); while it runs the page reads `GET ?run=<id>&steps=1` (the named steps; an empty
  list before the run's row exists). The answer → the prompt (`promptWire`), the settings, the notes, the prepared block,
  the clip it measured. The prepared run stays PAUSED until Run / Start over / a new Prepare cancels it (no expiry —
  CHANGES §12.2 answered: none).
- **Run = ONE workflow run** (not a model run): `POST /api/workflows/builtin:video|seedance/run` with `clip` (the trimmed
  copy Prepare measured, else trimmed now when over the cap — Measure refuses a longer clip), `characters: [{ characterId,
  outfitId (Pick… — her ★ default or the Library's — = the outfit's id; Own clothes / None = null), refAssets: { face, body, expressions } (asset ids,
  or URLs for a Library / Upload pick) }]`, `extra` = the note, **`promptOverride` = the prompt exactly as on the page**,
  **`analyze: false`** (Wan — its Gemini steps skip; Seedance has no such input: an override skips every LLM step), the
  settings, Seedance's `voice`. Then the paused prepared run is cancelled. The run shows in History (the analysis
  "skipped") and in the Feed. A prompt typed with no Prepare = the same call.
- **The price**: the run route's dry run (nothing run) gives the model step's rate at the chosen resolution; until it
  answers, the model table (Wan: pricing.ts — $0.0612 / $0.126 / $0.252 per s; Seedance: the catalog's estimated rows —
  ≈ $0.14 / ≈ $0.30 / ≈ $0.59). Seconds = the chosen length, else min(clip, cap). Only the model is priced (Run switches
  the analysis off). So a 0:15 Seedance clip at 720p reads ≈ $4.51 (the table's $0.300456), not the mock's flat $4.50.
- **The stage**: the run view every 3 s + the model row through useModelRuns (it carries the workflow stamp) for the
  finished video. **Reuse**: the run view's inputs back on the page (clip, character entry, note, `promptOverride`,
  settings, the model).
- §11.1: the Copy prices count at most 14 s (≈ $0.87 for a 0:15 reel) — they already did (copyModel.priceOf caps by the
  clip input's max; the set bar's fallback caps at 14); pinned in `trending:copy-golden` R10 and `studio:ui-golden` P.

## Decisions (ST1, made, not asked)
1. ~~The Auto outfit pick reads a trending reel's frames~~ — retired 2026-10-29 (AN1): the outfit is her ★ default outfit
   when she has one, else None, for every clip (trending, History, Upload) alike; Pick… / Own clothes / None by hand.
2. The clip picker's Library tab: the Library holds pictures; it shows "No clips in the Library." (not drawn).
3. Headings keep their colon ("Task:") — the text is the prompt as sent; the space / line end after it is kept, not drawn.
4. A word-level diff marks the edits (common prefix / suffix, then an LCS of the words between); a deletion marks nothing
   but Edited shows. A changed setting is marked too (§4.3 "not drawn").
5. The voice sample rides as a data: URI ≤ 3 MB (the presign takes images / videos only) — the run's own check decides.
6. The model switch keeps her picks; the note says the prompt was written for the other model.
7. The run's `note` is left empty (the run carries `params.source = "studio"` already).

## Gates
`studio:ui-golden` · `models:page-golden` (M removed) · `trending:copy-golden` (DM + R10) · `workflows:routes-golden` (M
→ the studio routes + Run's body as a dry run) · `shell:golden` · the walk `design/showcase/hairline-st1-walk.mjs`.

## Carousel (slice ST2, 2026-10-17 — CHANGES §7, §9; brief, notes and patch: `opus5-changes/2026-10-17-studio/st2/`)
**CR1 (2026-11-29, `docs/changes/2026-11-29-carousel-redesign.md`):** the page is now the Image Studio's look at its own
route `/studio/carousel`, in the Studio's A4 steps (CR1c): 1 Character (the card and menu) beside the fixed engine,
her face tiles · 2 Photo (the chosen photo's card; Upload · Library in the step's head — CR1d dropped the tabs and grid) · 3 Slides pinned
at the foot (the four styles as rows) with Run; on the right the output card (the big slide, the strip, the actions, the
pose) and Your sets; SC1 adds the scene styles Angle · Spot · Prop in step 3 (`docs/changes/2026-11-29-carousel-scene-styles.md`); the three panes and the phone tabs below are
history, the behaviour they describe is unchanged.
One photo + one character → N slides of her, seconds before or after the photo. Code: `CarouselMode.tsx` (the panes),
`useCarousel.ts` (the store + the calls; the draft per user in `rs.studio.v1.<user>.carousel`), `carouselView.ts` (every
string and rule — pure), `PhotoPicker.tsx` (the clip picker's frame with 3:4 tiles).
- **Address:** `/studio?mode=carousel&photo={source}:{id}[&for={character}]` — `history:<generation row>[#n]` (the row read
  under RLS: its n-th picture, its run, her — she becomes the character when no `for`), `trending:<post>[#n]` (the post's
  picture copied onto our storage, `POST /api/trending/copy` — free; the first when no n; a video first → the words),
  `library:<item>`, `upload:<own-storage URL>`. Do manually on a trending carousel post opens `trending:<post>#<n>` — PI1
  (2026-10-28): the slide the lightbox shows (n 1-based → `media[n − 1]`, copied free as before); the hint reads "Opens the
  Studio with picture n of this post". No other Studio change.
- **Inputs:** the photo (72 × 96, its name, `From History · run 3c90`, "The original rides with the set as its first
  picture.", Change ▾ = the photo picker: Upload · Library (opens the Library window) · History (the account's finished
  pictures) · Trending (the carousel posts' photos)); the character (Video's dropdown); **Face** = her face pictures only
  (★ first, the chosen ringed; no +, no Library, no Upload); How it's made.
- **The plan** (the old SlidePlan, re-skinned): four tiles Now (1–2) · Big · Moment · Pro (1–6), max 20 slides, Default ·
  4 × 2; the count, the slots and the price follow every change; locked while a run works; a change after a set clears the
  stage back to the slots (the set stays in the session strip). The tiles → `types.ts`'s plan (`withCount`: a count only
  where a tile differs).
- **Price:** `{n} slides × $0.028 · Nano Banana 2 · on your key`; Run ≈ n × the rate + the read ≈ $0.004 (CHANGES §12.3,
  Fable's call: the mock's total; Run's tooltip says the read is app-paid). The rate is the run route's DRY run (the edit
  step's usd ÷ n, cached per plan + character), $0.028 until it answers.
- **Run** = ONE run of `builtin:carousel` `{ photo, characterId, faceAssetId (an asset id — the chosen face, else her ★),
  plan }` with the page's own id — one History run, one Feed entry with N slides. The stage reads the run view every 3 s:
  the read, the `plan` step's `slides` (each slide's pose sentence, prompt and pictures), the `edit` map's items by
  `mapIndex` (made → the picture; running → the slot sweeps; failed → declined when the filter's words, else "Not made").
  Running: `run 8d2a · Nano Banana 2 · 3 of 8`, `Making 4 of 8`. Done: `The set`, `Elena/Valentine · run 8d2a · 7 of 8
  slides · $0.20` (made × $0.028 + $0.004), Download all (a zip: `00-original.<ext>`, `01-now_1.jpg` …) · Open in History ·
  Reuse (photo, character, face, plan back). The poses: before Run the line; after the read one row per slide (read-only,
  §12.4); a declined one red.
- **Retry · $0.028** (a failed slide that has a prompt): ONE model run of Nano Banana 2 through `POST /api/models/run` with
  the plan step's prompt + pictures for that slide and the edit step's fixed fields (`carouselView.EDIT_FIXED`, pinned to
  the definition in the golden) — no read again. It lands as its own model run in History / Feed (note "Retry of moment · 2
  · carousel run 8d2a (the Studio)"); the page reads its row every 4 s and fills the slot; the sub-line counts it.
- **Session strip:** the runs started here this visit as small stacks (two pictures offset 6 px) with the slide count.
- **The stage = ONE big slide + a strip (CS1, 2026-10-25 — Daniel: "make the carousels more visible in studio … show
  bigger and i can like select which one i see and see miniature icons of others"; brief, notes, patch:
  `opus5-changes/2026-10-25-carousel-stage/`).** The ST2 grid (the original 168 × 224 beside a 3-column grid) is gone.
  - **Big:** the selected entry at the largest 3:4 the pane allows (the pane is a size container: min(its height, its width
    × 4/3), ≤ 1200; 362 × 482 at 1440 × 900); the original file over its 400 thumb; a made slide or the photo opens the
    lightbox on a click (Video's; its ← / → move the stage along; a slide carries the photo as its Made from → Side by
    side); a slide being made = the photo dimmed .45 + the sweep bar; one not started dashed; a declined one red with its
    words. Its label top-left ("Photo" / "moment · 2"); arrows at its edges (on hover; always on the phone).
  - **The strip** under it: the photo first (its thumb marked "Photo"), then every slot in plan order — 3:4 thumbs 48 × 64
    (42 × 56 on the phone), the states as above, the Feed's ink ring on the selected one; centred while it fits, else it
    scrolls: the wheel over it scrolls it sideways, it keeps the selection in view (the strip alone — never the pane or the
    page), touch drags it natively.
  - **Which one is big** (`carouselView.stageFocusOf`, pure): the photo until the first slide lands, then the NEWEST one
    (the latest `finishedAt` of its edit item; without times, the last made in order) while the set is made; a click /
    key / arrow / swipe is the user's pick and is kept (no jumping when the next lands); when the set finishes the stage
    stays where it was; a set opened after it finished (a reload, a session tile) opens on its FIRST slide; a new run on
    the stage starts over; a pick that vanished (the plan shrank) falls back to the rule.
  - **Moving:** a click on a thumb; ← / → while the stage has focus (a click inside it; the focus follows the thumbs);
    the arrows; a swipe left / right on the big slide (the phone). Clamped at the ends (no wrap — the lightbox's rule).
  - **The words:** the stage header ends with the position — `3 / 8` (the slide's place among the slides), `Photo`.
  - **Actions** under the strip: this one's Open · Download (the original file) — or its Retry · $0.028 when declined /
    failed (the existing per-slide retry) — then, after a hairline, the set's as before (Download all · Open in History ·
    Reuse, once the set is done). The line under: the hint / the leave line / the run's error.
  - `/studio` now loads `lightbox.css` (it never did: a lightbox opened on a cold /studio — Video's since ST4 too — drew
    bare).
- **Phone:** Inputs ∣ Plan ∣ Stage; the Plan tab's 72-high rows with 44 targets; the Stage tab: the header with the
  position, the big slide as wide as the pane (a short phone: as tall as keeps the strip above the action bar), the strip
  (56), this one's Open · Download (44) or its Retry, then Download all · History · Reuse (44), the line, the poses; the
  action bar = the breakdown + Run (Run moves to Stage).
- Gates: `studio:ui-golden` sections R + CS1; `workflows:routes-golden` CA (the dry run prices slides × $0.028 + the read;
  the retry body); the walks `design/showcase/hairline-st2-walk.mjs` (ST2's stage selectors are superseded) and
  `design/showcase/cs1-walk.mjs` (the stage: fixture run views for done / being made — never a Run).

## Image (ST3)
(slice ST3, 2026-10-17 — Daniel: "instead of carousel there should be image, and for image there's Qwen 2.1, so we can
manually do Qwen 2.1 swaps. Keep the carousel. Just add Qwen 2.1. We will need to redesign the page, but it's okay for
now." No designer round: Video's skeleton and panes carry the Image built-in. Brief, notes and patch:
`opus5-changes/2026-10-17-studio/st3/`.) Code: `ImageMode.tsx`, `useImage.ts` (the store; the draft per user in
`rs.studio.v1.<user>.image`), `imageView.ts` (every string and rule — pure), `photoShare.ts` (the photo both photo modes
share).
- **The switch** is **Video ∣ Image ∣ Carousel**. `/studio?mode=image&photo={source}:{id}[&for={character}]` — the
  photo resolved as Carousel resolves it (History · Trending, a free copy · Library · Upload). **Switching Image ↔
  Carousel keeps the photo** (the newest photo either mode took comes along when the other opens with none in its
  address; her too when the mode has no character). Trending's "Do manually in the Studio" on a photo post still opens
  Carousel (Daniel: keep it) — Image is one click on the switch with the same photo.
- **Inputs:** the photo (`<image1>`, Carousel's picker with its own footer); the character with **Head · Body ·
  Expressions** thumb rows (the workflow's image roles — `head` is the character's `face` role; tagged `<image2>…4>`;
  ★ default = `pickAsset` for the Qwen 2.1 worker `qwen21-bfs` and kind `image`: tagged with the worker → tagged `image` →
  ★; `+N` = her pictures · Library… · Upload); **Clothing** Pick… ∣ None (Pick… = the Library on `outfits` →
  `outfitId`; None, the default, sends none — see the finding below); **Extras** ≤ 5 (Library… on `props`, Upload; each
  tile tagged with the `<imageN>` the writer and Qwen read it as — after the clothing when it goes; × removes); **Notes**
  → `task` (≤ 2000); How it's made (`Gemini 3.8 Flash writes the swap prompt from your notes and the pictures. Qwen 2.1
  replaces the person in the photo with her.` + the size line: the template's 1.4 MP unless Size is set).
- **Prepare ≈ $0.01:** `POST /api/studio/prepare { workflow: "builtin:image", photo, character_id, outfit_id | null,
  pictures, extras, task, id }` → ONE run of `builtin:image` with `stopAfter: "final"` (`prepareStopOf` now finds a `gpu`
  step too; `final` is the step whose output is the finished prompt — the writer's answer behind the template's
  head-swap opening and the two fixed appends: exactly what Qwen would read). Named steps while it works: `Character` ·
  `Write the prompt · Gemini 3.8 Flash` · `Final prompt`. The answer's `inputs.prompt` lands in the editor (plain text:
  the image prompt has no @tokens, its `<imageN>` tags stay text); edits marked + Revert as Video; a picture changed
  after Prepare (photo, her pictures, the clothing, the extras) adds "A picture changed since Prepare…". The prepared run
  stays paused until Run / Start over / a new Prepare cancels it. Notes: a picture the workflow picked differently; her
  default outfit that went in with None.
- **Settings:** Steps `20 ∣ 40 ∣ 60 ∣ 80` (80), Batch `1 ∣ 2 ∣ 3` (1), Seed, **Advanced** (LUT 0–1 · 0.3, Size 0.25–2.5 MP,
  "Template" puts it back to the template's 1.4 MP). The price: `{batch} × {steps} steps × $0.064 · Qwen 2.1 · billed by
  the app` (pricing.ts `estSwapUsd` per image — $0.032 / $0.043 / $0.054 / $0.064 —, the run route's dry run's gpu step ÷
  batch once it answers); Run ≈ batch × per image. Never "on your key" — the swap runs on the app's GPU, so no key
  refusal.
- **Run** = ONE run of `builtin:image`: `{ photo, characterId, refAssets, outfitId (null for None), extras?, task?,
  prompt (the page's — the writer is skipped, it ships as it reads), steps, batch, seed?, lutStrength? (≠ 0.3),
  megapixels? (set) }`; the paused preparation is cancelled.
- **The stage:** the photo as "The original" and her version(s) beside it (batch 2–3: the original + a row), contained
  at the photo's shape; running: `Qwen 2.1 · running` + `0:48 · usually 1:50` (pricing.ts `estSwapSeconds`, warm);
  done: `Side by side` · `Elena/Valentine · run 9b1c · 2 images · 80 steps · $0.128` (the run's recorded cost, else the
  estimate) + Open in History · Reuse · Download (each picture); the run view's `graded` outputs every 3 s. The session
  strip: a swap = its first picture.
- **Phone:** Inputs ∣ Prompt ∣ Stage; the action bar Prepare + Run (Run moves to Stage); the settings as 44 rows.
- **Finding (not fixed — `builtins/image.ts` is pinned by `workflows:builtins-golden`):** the built-in wires `outfitId:
  "$inputs.outfitId"` into the character step, whose rule is "absent = the character's default, null = none"; the run
  route's values check drops a null and the resolver drops an undefined key, so **None cannot reach the step**: a
  character with a ★ default outfit gets it as `<image5>`. The Clothing row says so ("Her ★ default outfit … still goes
  in"), and so does a prepared note. Fix = one line in the definition (e.g. the step reads `outfitId` through a script
  that turns "none" into null), a reviewed change.
- Gates: `studio:ui-golden` S; `workflows:routes-golden` IM; the walk `design/showcase/hairline-st3-walk.mjs`.

## Video · Props and Background (ST3 scope extension, 2026-10-17 — the rows are round 11's now: "Wan 3.0's inputs")
Daniel: "in Studio I can't add misc items for Wan 3.0". Wan only (Seedance has neither input); kept in the draft, sent
by Prepare and Run, put back by Reuse.
- **Props** (under the Outfit row; `builtin:video`'s `props`, ≤ 6): a 56-high thumb each with its `@ImageN` and its label
  under it (edited in place; red when Wan would refuse it — compose's `propLabelOk`: 1–120 characters, one line, no
  `@`), × removes; Library… (the Library on `props`) · Upload. A picture's name is its first label. **The real rule**
  (`builtins/scripts/video/prompt.js`, compose's `uploads()`): each prop goes in as its own `@Image` after the face, the
  body, the expressions, the outfit and the background, with a line `@ImageN — {label}: keep it exactly as pictured…`,
  and it appears "wherever the clip, the notes or the changes place them" — so the row says `Each goes in as its own
  @Image with its label, after the outfit and the background. Say in the note where it goes, by its label.`
- **Background** (under Props): `Keep the clip's` (no `backgroundId`) ∣ `Pick…` (the Library on `backgrounds` →
  `backgroundId`, its thumb, `Picked · Beach`, its `@ImageN`).
- **The editor's chips** follow the job's @ order: `studioView.wanTokenThumbsOf` maps each token text to the picture now
  in its place (a background and props shift the numbers after the outfit), `TOKEN_RE` reads `@Image1…12`.
- Bodies: Prepare `{ …, props: [{ url, label }], background_id }` (the route checks ≤ 6, our storage, the label, a UUID);
  Run's `inputs.props` / `inputs.backgroundId`. Gates: `studio:ui-golden` V, `workflows:routes-golden` IM.

## ST4 — Simple prompt, No picture, the sound, a bigger Side by side, the @ menu (2026-10-17)
Daniel: "In the Studio we also have to have a simple template. A simple prompt should not use Gemini, not any LLM, it should
just use a script." Brief, notes and patch: `opus5-changes/2026-10-17-studio/st4/`.

### Simple prompt
- Wan 3.0 only (Seedance's prompt is a structured text): an outline button **Simple prompt** left of Prepare, no price
  (free is never displayed), tooltip `Written from your inputs by a script — no model. Edit it as you like.`; the phone's
  action bar: `Prepare · Simple · Run` (the short word; its label stays "Simple prompt").
- A click → `studioView.simplePromptOf` (pure, pinned in `studio:ui-golden` X) writes the text into the editor as a typed
  prompt: no prepared line, no marks (a paused preparation is cancelled — free — as a new Prepare does). From what is in
  the slots, in the job's @ numbering (compose's uploads(): face, body, expressions, outfit, background, props):
  - `Create me a video same as @Video1 but replace the character with the character {Name} (@Image1, @Image2, @Image3) and make her wear the outfit of @Image4.`
  - fewer pictures: the list shrinks and renumbers (`(@Image1, @Image2)`, `(@Image1)`); the outfit takes the next number;
  - no outfit picture (Own clothes / None): the outfit clause is left out;
  - a background picked: `… and put her in the place of @ImageN.` after the outfit clause;
  - props are never named (they still ride after the background); the Note, when there is one, closes it as typed;
  - a man: "him". {Name} = the character's name as shown.
- Run = the typed-prompt path (`promptOverride` + `analyze: false`, the refers from the slots).

### No picture
- The slot menu of **Body** and **Expressions** has `No picture` after her pictures (the Face is required: the Wan job's
  checkJob and Seedance's plan refuse a job without one). An emptied slot shows a dashed 40 / 52 / 84 × 56 tile with `+`
  (it opens the menu) and no token; the rows after it carry their new token (`studioView.slotTokensOf` — Wan's and
  Seedance's orders); the editor's chips follow (`videoTokenThumbsOf`: a token with nothing behind it is red).
- The draft keeps `picks[role] = null`; Prepare's `pictures` and Run's `refAssets` send the role as **null**. Engine change
  (outside the Studio's files, flagged for review): the workflow character node (`readPicks`, `pictureIds`) and
  `wanJobBuild` (`ref_assets`) take a null body / expressions as "no picture of that role" — before ST4 an absent role
  was filled with her picker's picture, so emptying a slot could not reach the job. A null face is ignored. Reuse puts a
  run's null back as No picture. Pinned: `references:golden` W6–W7, `workflows:routes-golden` M (ST4 rows).

### The sound, the widths
- **Sound:** the speaker on the stage's cards is a toggle (`aria-pressed`; it was a drawing with no handler), one state for
  both cards and the clip tile's hover-play, kept in the draft (`sound`, on by default, kept across Start over); volume
  `SOUND_VOLUME = 0.5` (Daniel: "a bit too loud").
- **Widths:** with two cards (running / done / failed) the panes are 360 · 440 · 640 and the pair 300 × 533 each at 1440
  (the width binds), gap 12, 14 from the pane's edges; one card 360 · 540 · 540. **SR7 (2026-11-05):** the clip — and the
  pair — fills the stage's height: the stage's body is the cards' size container (padding 0 16 16; the pair's 0 14 14), the
  card min(its height, its width's 16/9) — the pair's min(its height less the line (30) or the actions (42) under it, the
  width's 8/9) —, from under `Stage` to above the session strip / the bottom edge, centred, never wider than the stage (was a
  fixed 540 / `100vh − 362px`: at 1440 × 900 the original is 412 × 732, was 302 × 538). A wider window grows the pair. The
  phone's Stage tab is unchanged (half the width each).
  A card click opens the Panel lightbox (her version carries the clip as its "Made from" source → Side by side there).

### The @ menu (scope extension 2 — Daniel: "when you type @ it should automatically show a dropdown of what images are available … also for Qwen")
- `PromptEditor.tsx`: typing `@` at a word's start opens a menu at the caret — one row per reference that has a picture
  (`studioView.tokenMenuOf`, from the chips' own source): Wan `@Video1 · the clip`, `@Image1 · her face`, …, the outfit,
  the background, each prop by its label; Seedance `@Image 1…` then `@Audio 1`; Image (Qwen) `<image1> · the photo`,
  `<image2> · her head`, …, the clothing, the extras. ↑ ↓ · Enter / Tab / click · Esc (the @ stays text); what is typed
  after the @ filters (`@im2`, `@out`). A pick replaces the typed `@…` with the token (a chip) and a space
  (`applyTokenPick`); in Image mode the token is `<imageN>`. The phone: the same menu, rows 40.
- Gates: `studio:ui-golden` X + Y; the walk `design/showcase/hairline-st4-walk.mjs` (39 checks; fixture run view, never Run).

## PG1 — the live progress, drawn (2026-10-19)
The Image card's bar fills by the Qwen worker's percent and its line reads `Qwen 2.1 · sampling 42 of 80 · stage 2 of 3 · 0:48`
(`usually 1:50` under it; the shimmer while a prompt is written), the session tile gets the 2 px bar at its foot; the
Carousel's stage header gets a 2 px bar filling by slides made / planned (and its stack tile); the Video card's fake
growing bar is GONE (Wan / Seedance send no progress — the time words only). `src/lib/progressView.ts`, `npm run progress:golden`;
notes `opus5-changes/2026-10-19-progress/`.

## Open in the Studio (OS1, 2026-10-19)
Daniel: "it takes the references, it takes the exact prompt without all the nodes … and displays it in the Studio … skip all
the Gemini stuff, all the preparing stuff. For Qwen and Wan for now, maybe Seedance later." Brief, notes and patch:
`opus5-changes/2026-10-19-open-in-studio/`. Code: `fromRow.ts` (pure — every rule and word), `openFrom.ts` (the reads),
`OpenedStatus.tsx` (the line); each mode's store opens `?from=`.
- **The way in:** the Feed lightbox's rail (feed variant) — `Open in the Studio` (outline, the sliders glyph, under Open
  workflow; its hint in the title) — and the phone details sheet's 48 px row; History: the List's 28 px sliders action
  (after Open workflow), an opened Board card's `Studio`, an opened phone row's 44 px row, the run view's item action
  (desktop bar + phone). Shown for a Qwen 2.1 swap row (→ Image), a one-person Wan 3.0 video — an old bar row
  (`params.job` + `params.uploads`) or a workflow's model row (`params.run`, roles from its run view / `params.references`)
  (→ Video), a carousel slide (→ Carousel: the photo, the plan, her face — the slides are made again, not the poses).
  Hidden: an upscale, Seedance, another model's raw run, two or three people, a swap row that never got its prompt, a batch.
- **The address:** `/studio?mode=image|video|carousel&from=<generation id | run id>` (a run id → its paid step's row; a
  carousel run → its inputs). A fresh draft keyed `from:<id>`; Start over drops `from`.
- **Exactly as sent:** the prompt is the field the model got — Qwen swap `row.prompt`; Wan workflow `params.run.sent.prompt`;
  Wan bar `params.prompt` trimmed (the submit trims it) — in the editor as a TYPED prompt (no Prepare line). The slots hold
  the row's pictures (her asset when it is still in her set, else the URL, the tile labelled `from the run`; never her ★);
  Clothing / Outfit the row's (`Picked · name` by its URL) or None; Extras / Props with their labels; Notes the row's
  task / note; the settings the row's (the exact seed — `seedRandom` off; Wan's measured length). A fact the row does not
  hold is left empty and SAID in a muted line (`The row does not record its seed: Wan 3.0 picked one, so Run picks a new
  one.`). The status line: `Opened from run 4b6e · exactly as sent · Open the run` → `… · edited since · …` after a change
  to the prompt, a picture or a setting. Run = the normal typed-prompt Run (Qwen `prompt`; Wan `promptOverride` +
  `analyze: false`); nothing is prepared or spent before it.
- Gates: `studio:ui-golden` OS (three REAL rows in `scripts/fixtures/studio/`), `feed:ui-golden` (o), `history:ui-golden`
  OS, `media:ui-golden` (o); the walk `design/showcase/hairline-os1-walk.mjs` (the admin account — it owns the rows).

## Quoted prices (QP1, 2026-10-21)
The price line reads the dry run's model step QUOTED on the user's key (docs/MODELS.md "Quoted prices (QP1)"): Wan `720p ·
$0.126 /s × 10 s · quoted on your key $1.26` (Run `$1.26`), Seedance `720p · quoted on your key ≈ $1.27 · 7 s` (the tooltip
"estimated from the clip" when the quote is partial), the Carousel `8 slides × $0.028 · Nano Banana 2 · quoted on your key`;
FALLBACK_RATE and the old words stay for the first paint and when no quote answers. SR6 (2026-11-05): on the Video screens
these words are the price line's title; the line drawn is `720p · 10 s · quoted on your key` (`… · on your key` unquoted) —
Run carries the total.

## References (AR1, 2026-10-24 — the picker below is SUPERSEDED by "Positions + her extras (EX1)")
Daniel: "they are engraved in there. Instead I want them easily accessible to the character references for that character …
multiple choices … maybe for some model it's better to have just one, just front view." Brief, notes and patch:
`opus5-changes/2026-10-24-adam-review/` (BRIEFS.md "AR1", `ar1/NOTES.md`). No designer round: the Video mode's slot rows.
- **The picker** (Image mode's Character section): one row per role — **Face · Body · Expressions · Solo · Full** — her
  versions as thumbs (★ badge, the selected ringed, `+N` = the rest · Library… · Upload · **Leave it out**). A thumb picks
  that version; **the ringed thumb clicked again leaves the role out** (the dashed tile, no tag; "Body: left out · pick one
  to send it"). Defaults as before: her ★ face, body and expressions (pickAsset for the Qwen 2.1 worker); **Solo and Full
  start out** (they go only when picked). **The Face cannot be left out** — its row carries the chip `needed by Qwen 2.1`
  (Qwen's head swap is built on it; no "Leave it out" in its menu). Clothing (Pick… ∣ None) and Extras stay as they were.
- **The numbering follows what goes** (`imageView.imageSlotsOf` — the order `swapGraph.swapRefsOf` keeps): the photo
  `<image1>`, then her face, body, expressions, solo, full that go, the clothing, the extras — 1..N, no gaps. The row tags,
  the clothing's and the extras' tags, the editor's chips, the @ menu and the placeholder ("<image1> is the photo, <image2>
  her face, <image3> her expressions.") all read it, so a typed prompt's `<imageN>` means what the chip shows. ≤ 10
  pictures in all, the photo included: a pick past it is refused ("10 pictures in all, the photo included: leave one out
  to add another."), the extras' add buttons go.
- **What is sent**: Prepare's `pictures` and Run's `refAssets` name every role — an asset id (a URL for a Library / Upload
  pick) or **null = not sent** (`imageView.refAssetsOf`; the face is never null). The Image built-in (version 4): the
  character step needs the face only; its `solo` / `full` outputs = the picked sheets; the message script numbers the
  pictures that go and writes the writer's sheet for them (docs/SWAP_PROMPT.md "AR1"); the gpu step's graph takes them in
  the same order (docs/SWAP_QWEN21.md). A typed prompt ships as is — its numbers are the user's (the chips show them).
- **Open in the Studio (OS1)** keeps the row's exact pictures — a role the swap did not send opens left out (null), a sheet
  it sent opens picked — and they are editable: a toggle makes the line read `edited since` (`openedSigImage` covers the
  five roles). Reuse puts a run's choice back (a null stays out).
- Gates: `studio:ui-golden` AR1 (+ S / Y / OS repinned), `swap:graph` (every subset), `workflows:builtins-golden`,
  `workflows:parity-golden` (a character without a body: both paths run without it, byte for byte), `workflows:routes-golden`
  IM AR1; the walk `design/showcase/ar1-walk.mjs` (34 checks: daniel at 1440 / 390 / dark, a real swap row on admin).
- **Untested on Qwen**: what the fewer-reference results look like is not known yet — Fable runs the paid checks.

## Positions + her extras (EX1, 2026-10-25 — supersedes AR1's picker above)
Daniel: "in the character, there should be face, body, expressions, and like extra … sometimes it can be face, sometimes it can
be a full character sheet, 'cause a full character sheet can have a face, and then some models are better like that." Brief,
notes and patch: `opus5-changes/2026-10-25-extras/` (BRIEFS.md "EX1", `ex1/NOTES.md`). No designer round: the Video mode's slot
menu. Code: `imageView.ts` (`imageSlotRowOf`, `imageSlotMenuOf`, `extraTilesOf`, `toggledHerExtras`), `prepareView.ts`
(`slotChoicesOf` — the grouped menu, pure, for both modes: EX2 brings it to Video), `useImage.ts`, `ImageMode.tsx`.
- **A slot is a POSITION, not a kind.** The Image mode's rows are **Face · Body · Expressions** (AR1's Solo / Full rows are gone:
  her sheets are extras). Each row shows the ONE picture in it — any picture of hers (an extra shows its label under the tile,
  another kind its name: "Body"; a Library / Upload pick; "from the run") — or the dashed tile; the tile and `+N` open the
  slot's menu. AR1's toggles per version are gone (a click on the tile opens the menu).
- **The slot menu** (Video's `SlotMenuBody` pattern): ALL her pictures, grouped — the slot's own kind first (★ first, then her
  order), the other two kinds (★ first), then **Extras by label** (A–Z; "extra · any") —, then **No picture** (Body and
  Expressions; never on the Face for Qwen 2.1 — its chip "needed by Qwen 2.1"; on an edit model the Face has it too), Library…,
  Upload. Her full-sheet extra may sit in the Face slot; any extra in the Body slot; the kind only sets the default (★ picks).
- **A note under the slots, Qwen 2.1 only**: "A tight face picture works best in the first slot (Qwen 2.1 swaps the head)."
- **The Extras row** starts with **her extras as toggles** (her Extras pictures by label, A–Z, off by default, the label under each;
  on = ringed with its tag), then the hand-added extras (Library / Upload, as before), then Add — ≤ 5 extras in all (hers + the
  others: "Five extras in all: leave one out to add another."), within the model's picture cap. A toggled extra goes in the
  order toggled, after the clothing and before the hand-added ones (`imageSlotsOf` counts both; the chips, the @ menu and the
  placeholder follow — a slot holding another kind is named by what it is: `<image2> her "Full sheet"`, its chip `her "Full
  sheet" in the face slot`).
- **What is sent**: Prepare's `pictures` / Run's `refAssets` = the three slots only (any of her asset ids, a URL for a Library /
  Upload pick, null = not sent); her extras by id — Prepare `extra_assets`, Run `extraAssets` (the built-ins' new input →
  the character step's `extras`); the hand-added extras by URL as before. The writer's sheet says what each slot holds
  (docs/SWAP_PROMPT.md "EX1"; the edit models' sheet the same, as a suffix on the slot's line).
- **Open in the Studio (OS1)** restores the positions (the row's pictures by her asset id / URL, any kind) and her extras (the
  row's extras that are her Extras pictures → toggled on; the rest plain extras); an AR1 row's solo / full sheet opens as her
  extra ("Solo sheet" / "Full sheet" since phase-bp; else a plain extra by its URL) with the note "Her sheet went before the
  clothing in this run; it now goes as an extra after it, so the prompt's numbers may not match." when the clothing went.
  `openedSigImage` covers her extras. Reuse puts a run's `extraAssets` back on.
- Gates: `studio:ui-golden` EX1 (+ S / OS / AR2 repinned to the three slots), `workflows:routes-golden` IM AR1 / EX1,
  `references:golden` W8–W12, `swap:graph`, `workflows:parity-golden` EX1 (the MCP path = the workflow path, byte for byte, with
  her full sheet as the face + an extra); the walk `design/showcase/ex1-walk.mjs` (31 checks, 1440 light + dark and 390).

## Video · positions + her extras (EX2, 2026-10-25 — the Video mode's side of EX1; Wan 3.0's part superseded by round 11's grid, "Wan 3.0's inputs" below; Seedance's stays)
Daniel: "sometimes it can be face, sometimes it can be a full character sheet … face is required in video swap." Brief, notes
and patch: `opus5-changes/2026-10-25-extras/` (BRIEFS.md "EX2", `ex2/NOTES.md`). No designer round: Hairline's own parts (the
Image mode's grouped menu and toggles). Code: `studioView.ts` (`slotRowOf`, `slotMenuOf`, `wanTokensOf` / `slotTokensOf`'s
`extras`, `videoTokenThumbsOf`, `videoExtrasOf`, `toggledVideoExtras`, `runBodyOf`), `prepareView.ts` (the models' `maxImages` /
`extrasMax`, Prepare's `extra_assets`), `useStudio.ts` (`herExtras`, `toggleHerExtra`), `fromRow.ts`, `VideoMode.tsx`.
- **A slot is a POSITION** (Wan and Seedance). The slot menu = EX1's (`prepareView.slotChoicesOf`): ALL her pictures, grouped —
  the slot's own kind (★ first), the other two kinds, **Extras by label** —, then **No picture** (Body / Expressions only: the
  **Face stays required**), Library…, Upload. A picture of another kind in a slot shows FIRST on its row, at its own width (an
  extra by its shape), said by what it is (`her "Full sheet" in the face slot`); `+N` = her pictures not on the row (every
  kind — the menu lists them all). The editor's chip for that slot says the same.
- **The Extras row** (between the Outfit and the Props): her Extras pictures as toggles (by label, A–Z; off by default; the
  label under each; its @Image when on). None of hers → "None of hers yet: a sheet, an angle, a tattoo — add them on her
  page." + Her page.
  - **Wan**: a toggled extra IS a prop — the first props, before the hand-added ones, **≤ 6 together** (the Extras and the
    Props rows both count the two: "2 of 6"; full → "6 in all, her extras and the props: leave one out to add another."; the
    Props' add buttons go). The numbering is compose's (face, body?, expressions?, outfit?, background?, then the props — her
    extras first); a label Wan cannot read (an @, a line break) is drawn red and refused by the run in words. The PROP line
    carries the label; `src/lib/wan/**` untouched (`wan:golden` 7/7). Simple prompt never names them.
  - **Seedance**: appended after the outfit (`@Image 5…`; fewer fixed pictures = fewer numbers), each named by its label for
    the director's brief; ≤ 10 (the character step's per-person cap — the model itself takes 30: the editor draws `@Image 1…30`,
    no longer 4).
- **What is sent**: Prepare's `pictures` / Run's `refAssets` = the three slots (any picture of hers by id; a URL for a Library /
  Upload pick; null = No picture); her extras by id — Prepare `extra_assets`, Run's character entry `extras` (the built-ins:
  Wan's who step `extrasAsProps`, Seedance's plan — docs/WORKFLOWS.md). The model switch keeps her extras within the new
  model's room.
- **Reuse** puts a run's `extras` back by id; **Open in the Studio (OS1)** reads a Wan row's LEADING props that are her Extras
  pictures (the run's entry names them by id, else by URL) as her extras toggled on — from the first prop that is not, every
  prop stays a prop, so the @ numbering opens exactly as it ran; `openedSigVideo` covers them ("edited since" once one is
  toggled).
- Gates: `studio:ui-golden` EX2 (+ D / E / V / X repinned: `+N` counts every kind; the menu is grouped; the tokens carry
  `extras`), `workflows:parity-golden` V (07-props with her extra = the MCP path byte for byte), `seedance:golden` E,
  `references:golden` W13–W16 (the node's `extrasAsProps`), `workflows:routes-golden` EX2, `workflows:builtins-golden` (v5 / v2
  pins, the cap = the schema); the walk `design/showcase/ex2-walk.mjs` (1440 light + dark, 390; dry runs only).

## Wan 3.0's inputs (round 11, slice SR2, 2026-10-31)
Daniel: "it shouldn't be this strict — you need face, you need a body, you need an expression… the defaults are picked by
default, but you can also uncheck them"; "there's too many options here… just put the library in". Spec: the round 11
handoff CHANGES §3, §8 + `RULE-actions.md`; brief `opus5-changes/2026-10-31-studio-round-11/BRIEF.md` "SR2" (decisions 5, 6,
13). Code: `studioView.ts` (`herGridOf`, `herNumberingOf`, `toggledHerPicks`, `withAddedPic`, `herPicksFromSlots`,
`picksOfNumbering`, `picsSigOf`, `wanGridTokenThumbsOf` — pure), `useStudio.ts` (`pics`, `toggleHerPicture`,
`wanNumberingOf`), `inputs/*` (plain props, the bulk reuses them), `VideoMode.tsx`.
- **Her pictures are open.** One grid of ALL her pictures in her page's order (faces, body, expressions — each ★ first — then
  her extras), each a `role="checkbox"` tile (the tick, ★, its `@Image` token while ticked; SR6: no label under it — `Face ★` /
  `Selfie · extra` and the picture's name are its title, the label and the token its aria-label), then the add tile
  (`Library` · `or Upload`: a picture for this run, an extra). The header reads `Her pictures` (SR6: no count, no `Her page
  ↗`); under the grid only the red no-face line. Her ★ defaults start ticked (the
  slots' old rule: tagged for the model → for videos → ★); switching her ticks the new one's. The draft keeps the ticks
  (`pics`); `null` = read from the slots + her extras (a draft from before round 11, Reuse, Open in the Studio).
- **The numbering** (the job's order, unchanged): the first ticked face → `@Image1`, the first body → the next, the first
  expressions → the next, the outfit, the background, then **every other ticked picture as an extra in grid order** (Wan
  reads an extra as a labelled prop), then the props; ≤ 6 extras + props (a 7th is refused in words). Taking one out
  renumbers at once; the chips follow (a token with nothing behind it is red, `No picture in this place now`).
- **The payload is today's**: `refAssets { face, body | null, expressions | null }` (an id, or a URL for a picture that is
  not hers) + her extras by id in the character entry's `extras`. **Except**: the character step takes only her Extras
  pictures in `extras` (`nodes/character.ts`), so when an extra is another kind (a second face) or a Library pick, every
  extra rides, in the same order, as the first `props` by URL with its label — the job and its numbers are identical, no
  engine change. Prepare sends the same pictures. No face ticked → the red line; Prepare, Simple prompt and Run wait.
- **The outfit is one row**: her ★ default (or the Library's pick) · `Library` · × (`No outfit picture` — she wears what the
  woman in the clip wears, or what the note says; SR6: the picture's name and `★ her default` are its title, the empty
  state's line the title of `No outfit picture`). Round 10's Own clothes and None (both `outfitId: null`) are one state,
  `none`; `own` reads as `none` on load, Reuse and Open in the Studio. The Copy sheet keeps its three modes.
- **Background · Props**: two rows with `Library` (the Library's None puts the clip's background back; SR6: a picked one's
  name is its picture's title); the props' tiles under their row (label edited in place, ×). The Extras section, the Props paragraph and the Model section are gone.
- **After Prepare**: a change of her pictures' places adds `Her pictures changed since Prepare, so the @Image numbers moved.
  Prepare again, or edit the prompt.` (ink; `PreparedState.picsSig`), else the outfit's note. The refused block names the
  model: `No key for Wan 3.0 yet. Runs are paid on your own key.` · `Connect it on Settings` (any key the run needs; → `/settings#keys` — ST1, 2026-11-05: "Costs" / `/credits` before; "Top up on Settings" likewise).
- **A clip over 14 s**: `The clip was trimmed to its first 14 s, as a copy. The original stays as it is.`; the stage reads
  `0:42 · uses 0:00–0:14`; Length `Auto · 14 s`. Prepare trims at the server; a Run without Prepare (Simple prompt, a typed
  prompt) trims first through `POST /api/video/trim` (a copy) — when the clip's length is known.
- **The drafts** (with SR1): Wan keeps `.video`, Seedance has `.seedance`; save() stamps `savedAt` and writes the key and
  draft it was asked with; begin() flushes a waiting save before it swaps modes; a `.video` draft left on Seedance from
  before round 11 moves once to `.seedance` (when that key is empty) and Wan opens empty.
- **Every Studio screen (the SR2 follow-up)**: no "…" on a label (`Pick`, `Library`, Image's Clothing `Pick`, Carousel's
  `Pick`), Image's Revert a quiet button; a missing key names the model, never the provider (`modelKeyRefusal`): `No key
  for Qwen 2.1 yet. …`, an edit model's name, Carousel's `No key for Nano Banana 2 yet. …` · `Connect it on Settings`.
- Gates: `studio:ui-golden` SR2 (+ D / F / G / H / N / O / V / X / OS / EX2 repinned); `wan:golden` 7/7.

## Wan 3.0 bulk (round 11, slice SR4, 2026-10-31; round 12, slice SR5, 2026-11-05)
Daniel: "an option to just run a couple… a specific one" (SR4: the table, option A); round 12 (2026-11-01): "we're basically
never going to be using same outfit, same background, same prop for all of them" · "I should be able to actually see what's
happening in the reel" · "I should be able to add references from this big right side" · "just make it go back in the
navigation". Spec: the round 12 handoff (`design/2026-10-31-saturday-studio-brief/handoff/wan-bulk-round-12/` CHANGES §1–§3,
`Bulk2*.dc.html`) over round 11's CHANGES §5.3, §5.5, §5.7, §5.8, §7, §8; briefs `opus5-changes/2026-10-31-studio-round-11/
BRIEF.md` "SR4" and `opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF.md` (F1–F11). Code: `studioView.ts` (BULK_COPY and
every rule — `bulkViewOf`, `bulkRowOf`, `bulkRefGroupsOf`, `bulkTagsOf`, `bulkOwnOf` / `bulkRediffOf` / `bulkSharedOf` /
`bulkRound12Of`, `bulkStaleOf`, `bulkRunSourceOf`, `bulkReelNavOf`, `bulkSourceLineOf` — pure), `useStudio.ts` (the bulk
branch of the draft, the actions, the poll), `bulk/BulkMode.tsx` (the table, the phone, the mount), `bulk/bulkReads.ts`,
`StudioPage.tsx` (the mode row of a reel opened); the door's row in `door/doorView.ts`.
- **The draft:** `/studio/wan?reels=<two or more>&for=&src=` → `{ kind: "bulk", shared, reels, src, handoff }` in the Wan key
  (the same reels + For keep it; `?reel=` / `?from=` replace it, and it replaces a single — the old one's paused prepared
  runs cancelled). `shared` = what goes to every reel: her pictures, the note, the settings — **never an outfit, a
  background or props** (F1: `bulkSharedOf` keeps them empty; her ★ default outfit never applies in a bulk). Each reel = its
  clip (our copy, `POST /api/studio/clip`, 3 at once), left out, ticked, its **own** — its outfit, background and props live
  only here; her pictures, the note, the settings when changed on its screen (absent = as for all) —, its prompt, its paused
  prepared run, its run, `stale`. The page draws ONE draft: the shared inputs (the left pane) or a reel's own over them (its
  single screen, `?open=3`); every change goes back into the bulk. Her switched = every reel's (their own pictures of her
  go; their outfits stay). A bulk saved before round 12 loses its shared outfit / background / props on load
  (`bulkRound12Of`; an own "no outfit" is as for all now).
- **The left** (§2.1; SR6): `For all 6 reels` (the reels in) alone; her grid (the add tile `Library` / `or Upload`; red `Wan
  3.0 Prime needs one picture of her face.`); the note `For every reel. Optional`; Settings 2 × 2 (the length line is the
  header's title).
- **The right** (§2.2–§2.3): the header ☐ (select every reel) · `Reels` `6 in · 1 left out · 2 run on their own` · Simple
  prompts · `Prepare all ≈ $0.07`; the status line (set up: nothing — SR6; the others round 11's) + `Open the workflow`; one row per reel
  (`16 · 168 · 168 · 1fr · auto` — SR7, was 112; about two at 1440 × 900, the list scrolls): ☐ (a reel that can run now) ·
  **the original** 168 × 299 (SR7, was 112 × 199; `Original`, ▶ + its length on a 51-high gradient, the 3 px used bar over
  14 s — the chip and the length their size; plays on hover with sound) · **her version** (the slot, the same size:
  `lands here after Run` · spinner `Preparing` / `writing its prompt` · `ready to run` · spinner `Running` / `1:12 · about 3
  min` · her video in the same chrome once finished · `Left out`) · line 1 (`1 @lena.moves 0:11 · ≈ $0.67` + `· trimmed to
  its first 14 s` | the status: `Not prepared` · `Preparing…` · ✓ `Prepared run 5e41` · ✓ `Written Simple prompt` · `Running
  1:12` · `Finished run 7a14` · `Left out` · `Pictures changed`) · References: `For all` (her ticked pictures, 76 × 101 — SR7, was 60 × 80,
  read-only) ∣ `This reel` (its outfit — white, `contain` —, its background, its props, each with ×; `+ Outfit` while it has
  none, `+ Picture` while the 6 have room; none of them while it prepares, runs or has run; SR6: a tile carries its token
  only — its name is its title —, the groups' old words `Her pictures · for all` / `This reel · only here` their titles); the
  tokens as the job numbers them (F2: her places, the outfit, the background, her extras, the props) · the yellow chips (its
  own note, `Prompt edited`; not drawn: `Her pictures`, `Settings: …`) · ▶ `Open ›` × / `Put back`. A left-out row (.45):
  `Left out of this bulk. Nothing is prepared or run for it.` The footer is round 11's without the arithmetic (SR6: `4 reels ·
  43 s · on your key`, after a run `… · paid on your key`); running with no outfit is allowed.
- **A reel's own pictures** (§2.4, F3): `+ Outfit` → the Library on its outfits for her (None = no outfit); `+ Picture` → the
  Library over everything (a background while it has none, anything else a prop by URL, labelled with its name); × takes
  one off. They patch THAT reel through its view, as its own screen does — the row and the screen are the same list.
- **Pictures changed** (F4): a reel prepared or written (or failed) whose outfit / background / props — or her pictures on
  the left — change goes `stale`: its paused prepared run cancelled, `prepared` → null, its prompt kept; it reads `Pictures
  changed` (its title says why), cannot be ticked, has no ▶, and Run all waits while any reel is stale. Prepare all, Simple
  prompts, or its own screen (Prepare, Simple prompt, an edit by hand, Run there) write it again.
- **Prices** (round 11 §7): a row = min(length, 14) s (or its own Length) × the rate (the run route's dry run, FALLBACK_RATE
  until it answers); every total = the sum of its rows; Prepare all = ≈ $0.01 × the reels it would prepare. No $0, no "free".
- **Actions** (round 11 §5.7): Prepare all = one Studio Prepare per reel in (`POST /api/studio/prepare`, 3 at a time, each a
  paused run). Simple prompts = `simplePromptOf` per reel. ▶ (and Run on a reel's screen) = today's single Run for that reel.
  Run ticked / Run all / Run the other = ONE `builtin:video` batch — `items` = each reel's full inputs (clip, characters[0]
  with ITS outfit, its props, its backgroundId, `extra`, `promptOverride`, `analyze: false`, its settings), `concurrency: 8`,
  note `Bulk in the Studio · n reels`; then each paused prepared run that went is DELETEd. Statuses from the batch's view
  every 3 s; her version = the generation the run made (`bulk/bulkReads.ts`); `Download n` through the set bars' zip of the
  originals. No `trending_copies` row.
- **A reel opened** (§3, F5–F6): the single Wan screen for that reel; no band. The mode row: `‹ Wan 3.0 Prime bulk` (titled
  `Back to the bulk, all 7 reels`; the table comes back at its scroll) · `Reel 3 of 7` (the h1) · `@lena.moves · 0:12 · for
  Elena/Valentine` · `Changes here are for this reel only` · ‹ › (30 × 30, labelled `Reel 2 of 7` / `Reel 4 of 7`, left-out
  reels skipped, round the ends; replace) — no Start over. Its Outfit / Background / Props rows ARE its own pictures (the
  outfit it was given, or `No outfit picture` — never `★ her default`, no tag); `Only this reel` only on her pictures and the
  note it has of its own. Phone: the pushed strip — Back → the bulk, `Reel 3 of 7`, ‹ › as its actions.
- **Phone** (not drawn): tabs `Inputs ∣ Reels`; a row = the clip · the handle and the price · the status (her version's
  still) · `Open ›` (the references and `+ Outfit` / `+ Picture` are on the reel's own screen); the 72 px action bar.
- **Undrawn states**: `Failed` (`--m-red`, its title the error's first line, ▶ again); a Prepare that failed `Not prepared`
  in red; a clip not brought in `No clip` (red, its words in the title — leave it out to run the rest); `Pictures changed`.
- Gates: `studio:ui-golden` SR4 (20 checks, round 12's fixtures) + SR5 (21: the empty shared inputs, a v1 bulk read, the
  References and their tokens, the + tiles and ×, her version's slot, the original's chrome, Pictures changed, the row's ×,
  the mode row of a reel opened, the renders desktop / phone / a reel opened, the retired parts); the walk
  `design/showcase/sr-round12-walk.mjs`.

## What the Studio says (SR6, 2026-11-05)
Daniel (testing round 12): "remove her page … there's a lot of text … her pictures, 3 of 5, from trending, Instagram … titles
of images … why do we need to show this … it should be intuitive what goes where." The rule for the Video screens (Wan single,
the bulk, a reel opened; Seedance draws the same VideoMode): a word that NAMES what a picture already shows, or EXPLAINS what
a control does, is not drawn — it is the element's title (hover) and, where it helps, its aria-label. A state, a price, an
action, an input the model reads (a prop's label) and a count one acts on (`None · up to 6`, `2 of 6`) stay. Gone: `Her page`
(Wan's grid and the bulk; Seedance's Extras line keeps its link), her grid's count and the names under its tiles and the line
under it (the red no-face line stays), the outfit's / background's names beside their pictures, the clip's `From Trending ·
Instagram · 0:10` and `All 10 s go in. …` (the over-14 s line stays), the prompt's character count and `Prepare writes it from
the clip, or type your own.`, the stage's `The clip, until you run` / `Her version lands next to it when you run.` and the empty
session strip, the price lines' arithmetic; in the bulk the band's explanation, the length line, the set-up status line, the
names under the reference tiles, `none yet` / `any other`, `· 8 run at once`. The strings stay in `STUDIO_COPY` / `BULK_COPY`,
marked "SR6". Left as they are (first-use or not in the list): `No clip yet` / the drop target's line, `Pick a clip first. …`,
`Her pictures show here once you pick her…`, a left-out row's line, the typed line, her version's `lands here after Run`.
Gates: `studio:ui-golden` SR6 (8 checks) + the repins marked "SR6 REPIN"; the walk `design/showcase/sr-round12-walk.mjs`
(steps `sr6-less-text`, `sr6-reel-dark`, `sr6-reel-390`, `sr6-single`, `sr6-single-390`; shots `out/sr-round12/sr6-*`).

## Models (AR2, 2026-10-24)
Daniel: "we should have Nano Banana, we should have Grok image, we should have ChatGPT image. All of them should be
available." Brief, notes and patch: `opus5-changes/2026-10-24-adam-review/` (BRIEFS.md "AR2", `ar2/NOTES.md`). No designer
round: Video's Model seg. Code: `src/lib/imageEdit/models.ts` (the three models' facts, pinned to their schemas),
`src/lib/imageEdit/sheet.ts` (the writer's sheet), `imageView.ts` (the rules and words), `useImage.ts`, `ImageMode.tsx`.
- **The switch** (the Image inputs' **Model** section, before How it's made — Video's seg, two by two): **Qwen 2.1** (the
  worker, `builtin:image`, the default) · **Nano Banana 2** (`google/nano-banana-2/edit-developer`) · **Grok Imagine Image
  2.0** (`xai/grok-imagine-image-2.0/edit` — the non-developer variant: it takes 5 pictures, its developer twin 3) · **GPT
  Image 2** (`openai/gpt-image-2-developer/edit`). The user's favourites come first (AR4 — the order only; Qwen's favourite id
  is the app model `worker:qwen21-bfs`); the chosen model's line under it ("Nano Banana 2 edits the photo with the pictures
  you pick · on your key"). The draft keeps the model and each edit model's settings (a fresh draft keeps them too).
- **The same form for all four**: Photo · References (AR1's picker) · Clothing · Extras · Notes · Prompt (+ Prepare) · the
  settings · the price. Per model:
  - **references**: Qwen 2.1 needs the Face (its chip, locked); on an edit model **every role is a choice, the Face too**
    (its ringed thumb clicked again / "Leave it out" in its menu; Prepare and Run send `face: null`). Back on Qwen a face left
    out comes back (her ★).
  - **the cap**: the model's pictures in all, the photo included — Qwen 10 · Nano Banana 2 14 · Grok 5 · GPT Image 2 10. A pick
    past it is refused in words; more already picked than the model takes (e.g. switching to Grok) → the line under the
    references "Grok Imagine Image 2.0 takes 5 pictures in all, the photo included: leave 2 out." and Prepare / Run wait.
  - **the tags**: the way the model's prompt names the pictures — Qwen `<image2>`; Nano Banana 2 / GPT Image 2 take a plain
    list, so the tags read `1st · 2nd · 3rd …` and the placeholder says it in words ("the first picture is the photo, the
    second her face …"), no chips; Grok's schema documents `<IMAGE_0>`, `<IMAGE_1>` … (0-based) — those, with chips and the @ menu
    (`TOKEN_RE` + `<IMAGE_n>`).
  - **the settings**: Qwen's Steps / Batch / Seed / Advanced; an edit model's own schema settings as Video's `sv-set` selects (the
    phone: 44 px rows) — Nano Banana 2 **Ratio** (Auto first: its schema has no default, nothing sent) · **Resolution** 1K ∣ 2K ∣
    4K; Grok **Ratio** (auto) · **Resolution** 1K ∣ 2K · **Quality** Low ∣ Medium; GPT Image 2 **Size** (14 sizes, 1024 × 1024) ·
    **Quality** Low ∣ Medium ∣ High. A changed one is marked. Everything else stays at the schema's default (Grok's num_images,
    Nano's thinking level / web search / seed, GPT's format).
  - **the price**: the run route's DRY RUN of `builtin:image-edit` (the model + its settings; nothing run), its model step
    quoted on the user's key (QP1): `1K · Nano Banana 2 · quoted on your key $0.028` (Run `$0.03`); token-billed GPT Image 2
    `1024 × 1024 · Medium · GPT Image 2 · quoted on your key ≈ $0.0288` (Run `≈ $0.03`); before the quote answers / without one
    the price list's default tier `… · $0.028 · estimated`; Grok adds what its schema says each picture sent costs, in words
    (`… $0.07 + 3 pictures × $0.01` — the quote is asked without the pictures: they come from her character step). The refusal
    is Video's: no key → "No key for Nano Banana 2 yet. Runs are paid on your own key." + Connect it on Settings; over the balance →
    Top up on Settings (ST1).
- **Prepare** (≈ $0.01, the app's) on an edit model = `POST /api/studio/prepare { workflow: "builtin:image-edit", model,
  settings, photo, character_id, outfit_id, pictures, extras, task, id }` → ONE run of `builtin:image-edit` stopped after
  `final` (the writer's answer for THAT model — its sheet names the pictures its way); "Prepared with Nano Banana 2 · run 5e35 ·
  $0.0041 · Open the run"; a prompt prepared for another model says "Prepared for Nano Banana 2: prepare again for GPT Image
  2, or run it as it reads."
- **Run** = ONE run of `builtin:image-edit`: `{ photo, characterId, refAssets (every role, null = not sent), outfitId,
  extras?, task?, prompt (as it reads — the writer skipped), model, settings }`; the stage: `Nano Banana 2 · running` + the clock
  (no progress from the provider, no "usually"), done: `Elena · run 9b1c · 1 image · Nano Banana 2 · $0.028`; the outputs'
  `images`. Reuse puts the model, its settings and the roles back.
- **The Feed / History name the run by its model**: "Image · Nano Banana 2" (`imageEditNameOf` — the workflow's own name,
  "Image · Edit", holds no model); History's run view names the model step "Model · <the catalog's name>" from its inputs.
- **Open in the Studio (OS1)** on an edit model's row (a `builtin:image-edit` run's model row; History's run row too) → Image on
  that model: the pictures by the run's `roles` (its message step's output — else the row's references), the prompt exactly as
  sent (`params.run.sent.prompt`), its settings, the notes; `edited since` covers the model and its settings
  (`fromRow.editFromRow`, `openedSigImage`).
- Gates: `studio:ui-golden` AR2 (the table = the fixtures' schemas, the tags, the price words, the bodies, the store, the stage,
  the renders, OS1); `workflows:builtins-golden` AR2; `workflows:routes-golden` IM AR2; `quote:golden` D (Image · Edit); the
  walk `design/showcase/ar2-walk.mjs` (36 checks: daniel at 1440 light + dark and 390; the edit dry runs mocked in the page).

## Character swap (CS1, 2026-11-30 — `docs/changes/2026-11-30-character-swap-cs1.md`)
Image Studio's first **combo**: an engine made of more than one model (`src/lib/studio/combos.ts`, plain data; another
combo = one more entry in `COMBOS`). Character swap = the carousel picture swap: Neon describes the picture to reproduce
with the meta prompt, Depth Anything V2 makes its depth map, Seedream 5.5 edit makes her in it. With the combo on the
page has four steps: 1 Engine and character (the combo's main model's settings, price and Generate) · 2 Pictures (**To
reproduce** first, never sent to the main model; then **Depth map** = Image 1, locked; then hers, prefilled from her
Reels setup) · 3 **Meta prompt** (its own template menu, the box, "Write the prompt · ≈ price" = two runs started at the
same moment, CS1b; Neon's answer, editable) · 4 Prompt (`{{neon}}` = Neon's answer; what is sent is the slot filled).
- **The draft** (`studio-play:v1:image`) carries `combo` = `{ id, source, meta, metaTemplate, written }` (`written` = the
  last write: its picture, the depth map, the answer, and `jobs` = `{ depth, neon }`, each `{ run, at, state, error }`;
  it counts only while its picture is still the one to reproduce). Optional, so older drafts read back as they were (`readDraft`). A plain engine picked turns the combo off
  and keeps it (`withEngine`).
- **The stamp** of a combo try adds `combo` = `{ id, source, depth, meta, metaTemplate, answer, runs: { depth, neon } }`;
  `prompt` stays as typed (with `{{neon}}`), the filled one is the run's input (`stampSent` rebuilds it). Each run of a
  write is stamped `{ v: 1, page: "prep", part: "depth" | "neon", pair: <the other run's id>, combo, source, meta,
  metaTemplate }`, so it is never a try; `openedDraft` restores the page from a try or from either run (the other run,
  its `pair`, is read on).
- **Meta prompt templates** = `values.kind` "meta" in the prompt templates' store: only step 3's menu lists them, the
  prompt menus never (`fitsKind`); /studio/templates lists them under "Meta prompts".
- **The write (CS1b): two runs, in parallel.** "Write the prompt" starts, at the same moment from the page, the depth
  model's one-step run (`depthDefinition` = the Playground's `modelDefinition`, its picture field from the model's info)
  and Neon's (`neonDefinition` = `llmDefinition` on `parts` [the picture at edge 1600, the meta prompt] + `reasoning`
  on). Both take the `one` recipe as they are; no server change. Each is polled on its own: the depth map lands in the
  tray when its run is done, Neon's answer when Neon's is. A failed run says which ("Depth map failed" / "Neon failed")
  and is started again alone (*Make it again* / *Ask Neon again*); Write again replaces both.
- **The price on Write** = Neon's line + the depth run's dry run ($0.002). Neon's line is the MEASURED cost of the
  locked run's describe call ($0.062619, `NEON_WRITE_USD`, carousel test 2 in `src/lib/tutorials/carouselSwap.ts`),
  because the quote's LLM rule has no reasoning term and says $0.019 for this call. The button reads "≈ $0.065".
