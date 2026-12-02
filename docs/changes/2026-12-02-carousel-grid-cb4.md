# 2026-12-02 · The Carousel engine: his 2×2 Grid in; Angle, Spot and Prop out (CB4)

**Ask.** The owner (Bartolic, 2026-12-02 00:20–00:56Z, in the "Test carousel swaps" thread): "I already really liked Moment
and Pro, but also Now/Big; all of them are pretty good. The ones I don't like are the different angle, spot, and prop … I
don't like spot, and I don't like angle." · "the other four are good, tho". On the 2×2 grid test (one picture of four
shots, cut into four): "Let's go with grid 2. It's gonna work." Earlier: "you need to use 4K". Then (01:05Z): "the Carousel
engine's positions are exactly Now, Big, Moment, Pro + Grid" (Prop leaves too) and "keep 1k only the 2x2 is 4k".

**The template** (his approved wording, byte for byte): `/mnt/project-files/carousel-recipe/templates/C-grid-2x2.md`,
copied unchanged to **`docs/carousel/C-grid-2x2.md`**; the app's copy is `src/lib/carousel/grid.ts` (the reader prompt,
the strict `grid_reading` schema, the grid prompt's paragraph and fill-in, the Atlas body, the crop rule).
`npm run carousel:grid-golden` holds grid.ts to the .md byte for byte (and pins both by hash).

## What changed

**The bar** (Image Studio › Carousel): Positions = her pose's four (Now · Big · Moment · Pro, × 1–6, now ≤ 2, 1K as before),
then **Grid** on its own row (group "The grid") — "Four new views of the same place, from one 4K picture." (its title; the
row's line "Four new views, from one 4K picture." so it fits beside the stepper), its stepper "× 1" … "× 3" (grids);
each grid is four slides and the count line counts them ("12 slides"). The default: the four × 2 + Grid × 1 = **12 slides**
("Default · 4 × 2 + Grid"). **Angle, Spot and Prop are not offered** (not in the bar, not in the default; a page kept
before CB4 drops them). `lib/carousel/**` (their prompts, `prompts.ts` byte-identical), the MCP `generate_carousel` path
and the workflow's own `plan` input keep all seven; an old run's Angle / Spot / Prop slides still show ("Angle 1").

**Her bust picture.** The grid's third picture is her extra labelled **"Bust, clothes grey"** (`SWAP_BUST_LABEL`, the one
Character swap uses). Choice: **the Grid is blocked without it** (the template's "Image 3" sentence is kept as he wrote it):
the Grid row says "Needs her “Bust, clothes grey” picture" and Generate says "The Grid needs her “Bust, clothes grey”
picture: add it on her page, or turn the Grid off". The run refuses the same way, before the paid reading (below).

**The run** — `builtin:carousel` **version 4** (`lib/workflows/builtins/carousel.ts` + `lib/recipes/carousel.ts`, in parity):
- inputs + `grid` (number 0–3, **default 0**: the MCP, the Run sheet and every caller that does not ask stay exactly as
  before) and `bust` (her bust extra's asset id). The Studio sends `{ grid, bust }` only when the Grid is on; with no style
  on (the Grid alone) it sends `plan: { styles: [], perStyle: 2 }`.
- the slides' four steps (`reading`, `read`, `plan`, `edit`) now run `when: $inputs.plan.styles` (a plan with a style);
  their prompts, 1k, 3:4 and model unchanged.
- the grid's branch, after the slides: `gridRefs` · character · "Her bust picture" (her face + `extras: [$inputs.bust]`)
  → `gridReading` · script · "The grid's pictures and reading" (his reader prompt + her picture at 1536 px, strict
  `grid_reading`; the pictures [her picture, her face, her bust]; no bust → it refuses with the words above and is
  skipped) → `gridRead` · llm · "Read for the grid" (Gemini 3.8 Flash, 0.4, its cost on grid 1's row; once more on a
  transient failure) → `gridPlan` · script · "Write the grid's prompt" (his grid prompt filled in; one item per grid, the
  same prompt and pictures, seed −1 each; outputs `grids` · **`prompt`** · **`reading`**) → `grid` · model · "Nano Banana 2
  · 4K grid" (map over the grids, `expect: $inputs.grid`; `google/nano-banana-2/edit-developer`, **4k**, 3:4, seed −1;
  ≤ 3 at once; declined or out of time → once more; a failed grid skipped) → `split` · media · "Cut the grids into four".
  `gridRefs` / `gridReading` run `when: $inputs.grid`; each later one `when` the step before it answered
  (`$steps.gridReading.outputs.parts`, `…gridRead.outputs.json`, `…gridPlan.outputs.grids`, `…grid.outputs.image`), so
  once one is skipped nothing paid is sent after it. Every grid step is `onError: skip`: the slides made stay.
- outputs + `grids` (the 4K grids) and `gridSlides` (four per grid, in order; null where a grid was not made).
- **The run view**: the grid reading's answer (`gridRead` outputs `json` / `text`) and the filled grid prompt (`gridPlan`
  outputs `prompt`, `reading`, `grids`) are step outputs, for the follow-up slice that shows the steps in the try.

**The fill-in** (grid.ts `gridPrompt`, the script a port of it): the paragraph, a blank line, "Image 1: {shot}, {place},
{framing}. Keep these details from image 1 in every panel: {keep…}.", a blank line, the four "… panel: {shot n}" lines
(TL, TR, BL, BR). Fields trimmed; a field's own closing dot(s) dropped before the template's dot; `keep` joined with "; "
(empty entries left out); no keep → that sentence left out. The reading must have 4 shots, else the step says why.

**The crop rule** (the media node's new op **`split`**, `nodes/media.ts` `splitGridPngs`, sharp on the worker): a plain
crop into four equal panels, nothing else — width floor(W/2), height floor(H/2); panel 1 (0,0), 2 (W − width, 0),
3 (0, H − height), 4 (W − width, H − height). At 3584×4800 each slide is 1792×2400 at (0,0) (1792,0) (0,2400) (1792,2400).
An odd size: the right / bottom panels sit flush with the far edge, the middle column / row is left out (3585×4801 → x 1793,
y 2401). **Each panel is saved as lossless PNG** (whatever the grid's format: a JPEG cannot be cropped losslessly with
what the worker has; PNG keeps the decoded pixels exactly), its ICC profile kept, no colour conversion, no resize. The 4K
grid itself is kept as it is. The files: `uploads/<user>/grid-<run>-<step>-<attempt>-<g>-<k>.png`.

**Rows.** The grid's call is a model step like a slide's: **the 4K grid is its generations row** (Feed / All generations /
History / Costs), its cost on it. The four cut slides are not rows (a crop is no generation; a row per crop would need
Feed / History / Costs to learn a new kind — no migration in this slice): they live in the run's outputs, the Studio's try
and the zip.

**The try** (`CarouselTry`, `carouselRunOf`): each grid's four slides follow the styles', tagged "Grid 1 · 1/4" … "Grid 1 ·
4/4", the reading's four shots as their sentences (the tile's title); being made → "Nano Banana 2 is making its 4K grid";
a grid declined → its four declined; the branch refused → its four not made, with the step's words. The zip carries them
on (`slide-09.png` … after the styles'). The made-with line adds "the grid at 4K, cut in four". Again puts the Grid × n
back (an older run: the Grid off; Angle / Spot / Prop not offered).

**The price.** Generate: the styles' slides × the slide rate + their read ≈ $0.004, + grids × the grid rate + its read
≈ $0.004. The rates come from the same free dry run (the estimate's `edit` and `grid` rows; it skips the grid's steps
without a grid, and the slides' with no style); until it answers $0.028 a slide and **$0.056 a grid** (the 4K row; ≈ 1.4¢
a slide). The default 8 + 1 grid ≈ $0.29.

## Gates
`tsc` 0 · lint 0 errors on the touched files · `wan:golden` 7/7 · **`carousel:grid-golden` 28/28** (new) ·
`character-swap:golden` 251/251 (CB repinned: the positions, the plan, the default 12, the price, the press, Again, the run
read back with grids, the zip) · `workflows:builtins-golden` 328/328 (carousel pin repinned, version 4, the chains, the
estimate) · `workflows:parity-golden` 549/549 (the v3 graph-runner records compared with the grid's six skipped; section G:
the grid branch outline ↔ recipe with stand-in providers) · `workflows:worker:golden` 82/82 (H: the grid retries as an
edit) · `carousel:bulk` 75/75 · `mcp:carousel` 117/117 · `workflows:nodes` 287/287 · `workflows:routes` 230/230 ·
`system-runs` 25/25 · `studio:play` 91/91 · `studio:source` 49/49 · `studio:keep` 37/37 · `quote` 77/77 · `history:ui`
98/98 · `trending:copy` 94/94 · `workflows:catalog` 55/55 · `workflows:presets` 131/131 · `npm run build` clean.
`carousel:golden` needs the untracked `design/` samples (not on this machine). Failing before this slice and untouched by
it (none of their files changed): `studio:ui-golden` (SR1, the old Studio door), `media:ui-golden` (the `<video>` /
preload inventory), `workflows:golden` (its fake has no `rpc`).

**Walk** (Playwright, fake Supabase; Generate, Again and Cancel never pressed; the only POST, the price's dry run, answered
by the walk): 1440 light + dark and 390, 0 console errors, no sideways scroll. The bar: Her pose (4 rows) then The grid
(Grid, "Four new views, from one 4K picture.", "× 1"), "12 slides", Generate ≈ $0.29 (its title: "8 slides × $0.028 … ;
1 grid × $0.056 at 4K (four slides each), plus its read ≈ $0.004"); × 2 → 16 slides ≈ $0.34; the Grid off → 8 slides
≈ $0.23 (the dry run then sends no `grid`). Elena (no bust extra): "Needs her “Bust, clothes grey” picture" under the row,
Generate disabled with the words. A finished try (the default + one grid; the walk's 1200×1600 sample grid cut by the real
`splitGridPngs`): her picture + 8 slides + "Grid 1 · 1/4" … "4/4", the dots 13, the zip `00-original.jpg`, `slide-01.jpg` …
`slide-08.jpg`, `slide-09.png` … `slide-12.png`. Screenshots: `/mnt/project-files/character-swap-build/carousel-grid/`.

No migration; no new route; `src/lib/wan/**` and `src/lib/carousel/prompts.ts` untouched.
