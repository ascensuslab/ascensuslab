# 2026-10-31 · Studio round 11: the front door, Wan 3.0, the Trending panel, the bulk

**Program.** Daniel, 2026-10-31: "Studio needs to be completely redesigned … you click on Studio and first there is a selection
… Wan 3.0, Seedance 2.5, Image and Carousel … redesign everything that references Studio." The spec is the designer's round 11
(`design/2026-10-31-saturday-studio-brief/handoff/studio-round-11/` — README, CHANGES.md, RULE-actions.md, the screenshots;
untracked); the engineering brief with Daniel's and Fable's decisions is `opus5-changes/2026-10-31-studio-round-11/BRIEF.md`
(untracked). Four slices in two waves: SR1 (door · routes · strip · mode row) ∥ SR2 (Wan inputs · outfit · numbering · the
rule), then SR3 (set bars · the panel) ∥ SR4 (bulk). No migration; `src/lib/wan/**` untouched (`wan:golden` 7/7).

## SR1 — the front door, the routes, the strip, the mode row

**What changed.** `/studio` is the front door (CHANGES §2): four tiles → `/studio/wan | seedance | image | carousel`, Continue
(one row per mode with a draft, from the four localStorage drafts, newest first by `savedAt`) and Recent runs (`GET
/api/workflows/runs?limit=40` → the Studio's built-ins with no `stopAfter`, newest 8, `fetchRunThumbs`, → `/history/<run>`).
Each mode is `/studio/[mode]` (anything else 404s); the Video ∣ Image ∣ Carousel switch is gone and every mode screen has the
§1.3 mode row (`‹ Studio` · the mode's name as the h1 · [Bulk] · the source line · Start over); the phone gets a pushed strip
(Back → the door). Wan 3.0 and Seedance 2.5 both draw `<VideoMode model=…/>`; Seedance has its own draft
(`rs.studio.v1.<user>.seedance` — StudioPage begins the store as `<user>|seedance`, useStudio's `keyOf` maps it, and VideoMode
mounts only once the store holds that draft, so its model lock never touches the other one); Wan keeps the `.video` key. Every Studio link emits the new paths (`studioVideoHref`, `studioImageHref`, `studioCarouselHref`, `modeHref`,
`fromRow.studioFromHref`, the Playground's redirect in next.config.ts, the Qwen worker's Playground tile) plus
`studioReelsHref` for the bulk (`/studio/wan?reels=<id,id>&for=&src=`; until SR4 the first reel opens). A legacy
`/studio?mode=…` is still read and replaced on the client by its path, the other params kept (video → wan). The strip:
Feed · Studio · Playground · Characters · Trending · Saved · History · Workflows (Workflows last); the phone bar unchanged.
Image and Carousel drafts now carry `savedAt`.

**Files.** `src/app/(app)/studio/page.tsx` (the door + the legacy redirect), `src/app/(app)/studio/[mode]/page.tsx` (new),
`src/components/studio/{StudioPage.tsx, studio.css (mode row + door), studioView.ts (the URL part only), fromRow.ts
(studioFromHref), useStudio.ts (keyOf, one line), useImage.ts + useCarousel.ts (savedAt)}`, `src/components/studio/door/
{StudioDoor.tsx, doorView.ts}` (new), `src/components/shell/dest.ts`, `next.config.ts`, `src/lib/models/unified.ts`,
`public/studio/door/{wan,seedance,image,carousel}.webp` (new, 17–35 KB, 360 × 640, the handoff's mock stills — Daniel swaps
them by name) + `scripts/studio-door-pictures.mts` (new), `docs/STUDIO.md`.

**Repins.** `studio:ui-golden` A (the hrefs, the redirect), S (the switch → the mode row), OS + AR2 (`?from=` addresses);
`shell:golden` + `models:page-golden` (the strip order); `models:page-golden` + `models:golden` (the worker tile, the
redirect); `history:ui-golden` OS, `feed:ui-golden` (o), `trending:copy-golden` DM (the addresses). New: `studio:ui-golden`
A SR1 (paths, legacy, reels) + section SR1 (tiles, Continue, Recent runs, the renders, the mode row, the wiring).

**Strings not in the handoff.** Continue's states `preparing` · `run 7a1f` · `the prompt is in, not run` · `not run yet`
(Carousel), capitalised when no character is picked; `Bulk · n reels` (the brief's, until SR4); a run's `Failed` (decision
11's word) and `just now`. Reused: the mode row's idle line for Seedance = Wan's, Image / Carousel = their tiles' lines;
`No clip yet` / `No photo yet` / `From the Library` / `Uploaded` from today's copy.

**SR1 follow-up (Fable's decisions, same evening).** Recent runs keep only the four Studio built-ins (an edit model's
`builtin:image-edit` run left out); Open in the Studio's hint and the wrong-mode line say `Wan 3.0`, not `Video` (fromRow);
the phone's pushed strip carries Start over on its right (the same quiet button, hidden when empty) and keeps the Studio tab
lit (`PushedStripProps.tab`, AppShell). Repins: `studio:ui-golden` SR1 Recent runs, OS "the wrong mode" (`opens in Wan
3.0.`), and S "Qwen 2.1 … on your key" — the expectation lagged PK1 (2026-10-30), which put the swap on the user's RunPod key
and changed the words on purpose. New: the phone strip case.

## Decisions beyond the handoff (Fable)
- A door tile opens its mode's draft when one exists; "nothing loaded" (§2.5) is for when there is none. Nothing is ever lost
  from the door — Start over is the way to empty a mode.
- Recent runs = `builtin:video | seedance | image | carousel` only, prepared runs left out.
- A legacy link with a photo or a character and no `mode` keeps today's meaning (photo → Carousel, else Wan); only a bare
  `/studio` shows the door.
- The phone (not drawn): a mode screen's strip is a pushed one — Back → the door, the mode's name, Start over — with the
  Studio tab lit.
- A round-10 `.video` draft saved on Seedance moves to the `.seedance` key on first load (SR2, useStudio's load).

## SR2 — Wan 3.0's inputs: her pictures, the one-row outfit, the numbering, the rule

**What changed.** Wan 3.0's pictures are ONE grid of ticks in her page's order (faces, body, expressions — ★ first — then her
extras; then an add tile `Library` · `or Upload`), her ★ defaults ticked, switching her re-ticks (CHANGES §3.3). The numbering
is the job's: the first ticked face `@Image1`, body, expressions, the outfit, the background, then every other ticked picture
as an extra in grid order, then the props (≤ 6 extras + props); taking one out renumbers at once, the chips follow, a token
with nothing behind it is red (`No picture in this place now`). The payload is today's — `refAssets {face, body|null,
expressions|null}` + her extras by id — except that the character step refuses anything but her Extras pictures in
`extras` (`nodes/character.ts:350`), so when an extra is another kind (a second face) or a Library pick, the extras ride in
the same order as the first `props` by URL with their labels (same job, same numbers, no engine change). No face ticked →
the red line; Prepare, Simple prompt and Run wait. The outfit is one row — her ★ default · `Library` · × — and round 10's
Own clothes / None are one state `none` (`own` read as `none` on load, Reuse, Open in the Studio; both always sent
`outfitId: null`; the Wan template untouched). Background and Props are two rows with `Library`; the Extras section, the
Props paragraph and the Model section are gone (`VideoMode` reads `model` from the route; a draft holding the other model is
switched, `St.lockModel`). Seedance keeps its slot rows, Voice and Extras (decision 3) with the one-row outfit. The prompt pane
and stage take §3.7–3.8's words: Prepare's tooltip, `Open the workflow` beside the before line, the prepared line's second
line `Open the run · Open the workflow`, the Simple-prompt line, "Her pictures changed since Prepare…" (ink), the refused
block naming the model (`No key for Wan 3.0 yet. Runs are paid on your own key.` · `Connect it on Costs`, also for a missing
LLM key), the drop line + `Wan 3.0 takes up to 14 s.`, the over-14 s line `…trimmed to its first 14 s, as a copy…`. The rule
(§8): Revert and Library are quiet buttons, `Her page ↗`, `Pick ▾` — no "…" on Wan's inputs. New token `--m-lift`
(hairline.css, next to `--m-mark`) for SR3/SR4. The Video drafts (with SR1): save() stamps `savedAt` (the door's Continue
time) and writes the key and draft it was asked with; begin() flushes a waiting save before it swaps modes (no cross-mode
write on a quick wan ↔ seedance hop); a `.video` draft left on Seedance from before round 11 moves once to `.seedance`
(only when that key is empty — a newer Seedance draft wins) and Wan opens empty.

**Files.** `src/components/studio/{VideoMode.tsx, useStudio.ts, studioView.ts, prepareView.ts, studio.css}`,
`src/components/studio/inputs/{HerPictures.tsx, OutfitRow.tsx, BackgroundPropsRows.tsx}` (new), `src/app/hairline.css`
(`--m-lift`), `scripts/studio-ui-golden.mts`, `docs/STUDIO.md`.

**Gates.** tsc 0 · lint 0 errors · `studio:ui-golden` 309/310 at SR2's hand-off (the one FAIL was S, pre-existing on main;
since repinned — 314/314 after the follow-up below) · `wan:golden` 7/7 (`src/lib/wan/**` diff empty) · `trending:copy-golden` 94/94.

**Repins.** `studio:ui-golden` D (the slot rows drawn on a Seedance draft), F (the one-row outfit; + a draft saved with Own
clothes reads None), G (the prepared line ends at the cost; the second line; `Pick`; the before line's `Open the workflow`;
Revert quiet), H (the placeholder), N (no Model section), O (own = none), V (two rows, Library), X (the body left out in the
grid; the slot row on Seedance), OS (Video: the ticks, the outfit's name), EX2 (the Extras row → the grid; the EX2 face-slot
full sheet now reads as an extra → no face; the Extras toggles on Seedance). `render()` passes the draft's model (the route's
`model`). New: section SR2 (28 checks — the grid, the numbering, the payload both ways, the toggles and the 6, added
pictures, from slots, Run's and Prepare's bodies, the chips, the status variants, the refusal words, the over-14 s strings,
the renders desktop / no face / prepared + moved / typed / phone / Seedance; the drafts per mode: the move, the flush,
`savedAt`).

**Strings not in the handoff.** `Face · from the run` (a picture an opened run sent that is no longer hers), `sheet · extra`
for a Library / Upload pick (the drawn `Selfie · extra` shape), the tooltip `added for this run`, `Chosen by hand in the
Library.` under a Library-picked outfit (the Copy sheet's existing line), `None · up to 4` / `1 of 4` when her extras take
some of the 6, Seedance's `Seedance 2.5 takes up to 30 s.` in the drop and no-clip lines, the `Open the workflow` tooltip
`Video · Wan 3.0, in Workflows` (the mock's) and `The run in History`.

**Open questions.** (1) The engine refuses a non-Extras picture in `extras`; SR2 sends such extras as props instead. A
one-line relaxation in `nodes/character.ts` would let `extras` carry any of her pictures (Fable's call — engine lane). (2) An
EX2 draft / run with her full sheet IN the Face slot opens with that sheet as an extra and no face ticked (the grid places by
kind) — the red line asks for a face. (3) Her extras' order from an old run (EX2 toggled them in click order) becomes her
page's order in the grid.


### SR2 follow-up (Fable's decisions, 2026-10-31)
Decisions: keep the props fallback (relaxing `nodes/character.ts:350` is a later engine tweak); an old EX2 draft with her full
sheet in the Face slot opens with no face ticked (known, one time); grid order is the rule; the default ticks keep today's
rule (a Wan / video tag beats ★ — the "Her ★ defaults are in" line is off by that one case, noted for the designer).
Fixes: RULE-actions on every Studio screen — `Pick`, `Library`, Image's Clothing `Pick`, Carousel's `Pick`, the +N label
`Library · Upload`, Image's Revert a quiet button; a missing key names the model on Image and Carousel too
(`studioView.modelKeyRefusal`): `No key for Qwen 2.1 yet. …` / `No key for <edit model> yet. …` / Carousel `No key for Nano
Banana 2 yet. Runs are paid on your own key.` · `Connect it on Costs`. Files: + `ImageMode.tsx`, `CarouselMode.tsx`,
`imageView.ts`, `carouselView.ts`. Gates: tsc 0 · lint 0 errors · `studio:ui-golden` 314/314 · `wan:golden` 7/7. Repins: D
(+N label), R / S empty (`Pick`), S filled (Clothing); new: S Revert quiet, SR2 follow-up ×2.

## SR3 — Trending's and Saved's set bars per the rule, and the Studio panel

**What changed.** On the Trending tab and on Saved the set bar follows `RULE-actions.md` (CHANGES §4.1): the selection pill
(select-all icon `Select all 225` · `7 selected`, titled `7 reels` / `5 reels and 2 posts` · × `Clear the selection`), the
tools pill (30 × 26 icon buttons, 16 px, stroke 1.8, a full-word tooltip with the count — Trending: `Save to a collection` ·
`Download 7 originals` · `Copy 7 ids`; Saved: `Move to a collection` · `Download 7 originals` · `Copy 7 ids` · `Remove 7 from
this collection`), the only black button `Do in the Studio` (Studio glyph, no price, off at .4 when nothing can go) and `Done`
(quiet). The phone: the tools as 44 × 48 icon buttons + the black Do in the Studio. `Do in the Studio` opens the Studio panel
(§4.2–4.4) where the Copy sheet sat: 360 wide, `--m-panel` at the denser value with the blur, `Where they go` (a 2 × 2
radiogroup with the door's pictures; picked / can be picked / greyed with §4.3's reason lines), `For` (the Copy sheet's
character chips and default rule), the line, `Open 7 in the Studio →` + `Nothing is paid here. …`; collapsible to §4.4's bar;
on the phone a bottom sheet. The picks persist in the H4 store (`SheetInputs.dest` added) under the set's key; Open clears
it, ends Select mode and goes to `/studio/wan?reels=<ids in order>&for=&src=trending|saved` (one reel: `/studio/wan?reel=`),
or for ONE photo / post `/studio/image?photo=` / `/studio/carousel?photo=` (several open the first — out of this round). The
rule (§4.3): a reel → Wan 3.0, a photo (Saved's picture) → Image, a post → Carousel, an output nowhere, Seedance nothing; the
kind with the most entries decides and only its destination can be picked. The set's Copy sheet, its Queue and the bar's
price are retired on the Trending tab and Saved (decision 8); the lightbox's one-reel Copy sheet and `copy-run` are untouched.
New: Trending's `Download n originals` (the copy route, 8 a call, then one file or a browser zip).

**Files.** `src/components/trending/panel/{panelModel.ts, StudioPanel.tsx, panel.css}` (new), `TrendingSelect.tsx`
(ActionSetBar · ToolsTrending · ToolsSaved · ToolButton · CopyIdsTool · PhoneActionBar · StudioGlyph · useTrendingDownload),
`TrendingPage.tsx`, `src/components/saved/SavedPage.tsx`, `copy/useCopyData.ts` (`dest`), `trending.css`,
`scripts/trending-ui-golden.mts`, `scripts/saved-golden.mts`, `docs/TRENDING.md`, `docs/SAVED.md`.

**Gates.** tsc 0 · lint 0 errors · `trending:ui-golden` 287/287 (+32, section (r)) · `saved:golden` 189/189 ·
`trending:copy-golden` 94/94 · `wan:golden` 7/7 · `studio:ui-golden` 314/314 · feed 286 · history 90 · shell 114 · media 73.

**Repins.** `saved:golden` ×2 (source pins of the retired set sheet): SP1 "the way in starts the Copy sheet shut" →
`setPanel(null)`; PI1 (m) `copyRows` / `copyN` → `setShapeOf(…)` + `<StudioPanel … src="saved"`. Nothing else moved.

**Strings not in the handoff (SR3).** Saved's tooltips: `Move to a collection` · `Remove 7 from this collection` · `Remove 7
from Saved`; singulars `Download 1 original` · `Copy 1 id`. The undrawn lines, the same rule said the same way — one reel:
`Copies the reel. Opens it in Wan 3.0.`; photos: `Puts her in the photo. Opens it in Image.` · `One photo at a time for now:
opens the first of the 3.` · `Takes reels, not photos.` · `Takes posts, not photos.` · `Takes no photo. It makes originals
from templates.`; posts: `Makes her version of the post. Opens it in Carousel.` · `One post at a time for now: opens the first
of the 3.` · `Takes reels, not posts.` · `Takes photos, not posts.` · `Takes no post. …`; posts in the majority: `Opens the
first of the 5 posts. Leaves out 2 reels.` · `5 of the 7 are posts. Pick reels only to use it.`; a tie: `Opens the reel.
Leaves out 1 post.` · `1 of the 2 is a reel. Pick photos only to use it.`; outputs: `Leaves out 2 outputs.` · `Takes reels,
not outputs.`; three kinds: `Takes no reel, post or photo. …`. The line under For — one reel: `Opens Wan 3.0 with the reel.
Her pictures, the outfit, a note and the settings are set there, it shows its price, and nothing runs until you press Run.`;
Image / Carousel: `Opens Image with the [first] photo. The settings are set there, it shows its price, and nothing runs
until you press Run.`. The footer: `Open 1 photo in the Studio` (the count of what opens), `Open in the Studio` (nothing can
go), `Nothing is paid here. It shows its price in the Studio.`; the dock `Image · 1 photo` / `Carousel · 1 post`; the sub
`… from Saved`; the phone sheet's Done reads `Collapse` (H4's word).

**Open questions.** (1) A profile's library keeps its H3/AR3 bar (Copy n reels… ≈ $x, the set Copy sheet with Queue,
Recreate) — the brief puts the libraries' bars out of this round; switch it too (Recreate needs a place)? (2) The Trending tab
still picks reels only (H3), so screen 22's mixed set comes from Saved; Trending's carousels pickable = `pick = libraryPick` on
the tab (two lines). (3) One reel opens the single screen, not a bulk of one. (4) Several photos / posts: the footer counts
what opens (`Open 1 photo in the Studio`), not `Open 3`. (5) `--m-panel`'s denser value is redefined on the panel in
`panel.css`; a hairline token would be cleaner (not SR3's file). (6) The phone bar drops Clear (= Done since SP1).


### SR3 follow-up (Fable's decisions, 2026-10-31)
A profile's library takes the same bar and the panel; AR3's Recreate becomes a tools-pill icon (`Recreate 2 posts with
Qwen`, off as `Recreate posts with Qwen`; RecreateSheet as before). Dead for sets and removed: CopySheet's set mode (the
one-reel sheet renders byte for byte as before; `mode` / `placement` narrowed to `"one"` / `"rail"`), copySheet.css's row
rules, TrendingSelect's `SetBar` / `PhoneSelBar` / `useSetPrice` / `QueuedToast` / AR3's Recreate buttons, the toast's CSS.
The Trending tab picks picture-first posts too (`pick = libraryPick`), so screen 22's mixed set happens there; Download
takes a post's every file (≤ 8 items / 60 files a call). The denser glass is a token, `--m-panel-2` (hairline.css, light .92 /
dark .86); round 10's `--m-panel` is unchanged. One reel opens the single screen; the footer counts what opens — both as
built. **Known edges:** a Saved picture of a video slide counts as a photo and goes to Image, which refuses a video;
Trending's Download zip is built in the browser (≈ 1.2 GB at most). Gates: tsc 0 · lint 0 errors (27 warnings) ·
trending:ui 275/275 · saved 189/189 · trending:copy 94/94 · studio:ui 342/342 · wan 7/7. Repins: trending:ui (k) bar /
phone bar / toast, (m) Save to…, (n) the library's bar, (o) labels, (p) the tab's rule, (r) CSS + wiring; trending:copy M ×4
(the set sheet → the one-reel sheet).

## SR4 — Wan 3.0 bulk, and a reel opened from the bulk

**What changed.** `/studio/wan?reels=<two or more>&for=&src=` opens Wan 3.0 **bulk** (CHANGES §5, option A — the table): the
Wan draft becomes `{ kind: "bulk", shared, reels }` in the same `.video` key (decision 4; one reel = the single screen; a
single hand-off replaces a bulk and the reverse, as Start over would). Left, `For all n reels`: the single screen's own
inputs (SR2's HerPictures / OutfitRow / BackgroundPropsRows `Each clip’s own`), the note `For every reel. Optional`,
Settings 2 × 2, the length line. Right: `Reels` + `6 in · 1 left out · 2 run on their own`, Simple prompts, `Prepare all ≈
$0.07`, the status line (six variants) + `Open the workflow`, one 80-high row per reel (☐ · # · the clip that plays on hover
· `@handle` `0:11 · ≈ $0.67` · its References in @ order, 30 × 40 · `Only this reel` tags / `As for all` · its status · ▶
`Open ›` × / `Put back`), the footer (the price line · `Run 2 ticked` · `Run all 6` / `Run the other 4` / `Running` /
`Download 6`). **Prepare all** = one Studio Prepare per reel (marked at once, sent 3 at a time; each a paused run). **▶** =
today's single Run for that reel. **Run ticked / Run all** = ONE `builtin:video` batch whose `items` are each reel's full
inputs (incl. `promptOverride`, `analyze: false` — declared inputs, merged by the engine: no engine change), 8 at once; then
the paused prepared runs that went are DELETEd. Statuses from the batch's view (`children`) every 3 s; her version from the
generation the run made; `Download n` through the set bars' zip of the originals. A reel opened (`&open=3`) is the single
Wan screen with the §6 band (`‹ All 7 reels` · `Reel 3 of 7` · ‹ › · the tiles with the yellow dot · `Use them for all 7`)
and `Only this reel` on the inputs it has of its own; Run there runs that reel only. The door's Continue row reads `Wan 3.0
· Bulk · 7 reels from Trending` / `for Elena/Valentine · 6 prepared, 1 left out, not run`. Phone: tabs `Inputs ∣ Reels`,
collapsed rows, the 72 px bar. Also: a preparation's answer now lands only on the draft still waiting for that run (before,
one arriving after Start over / a new hand-off was written into the new draft), and a run is followed once.

**Files.** New `src/components/studio/bulk/{BulkMode.tsx, BulkBand.tsx, bulkReads.ts}`; `studioView.ts` (BULK_COPY + the
pure bulk model; `readStudioParams` reads `open`), `useStudio.ts` (the bulk branch: load/save, begin, the view ↔ bulk
write-back, the actions, the poll; Prepare routed by run id), `StudioPage.tsx` (the mount, the Bulk tag, the source line,
Start over), `door/doorView.ts` (the bulk's Continue row only), `studio.css` (an appended bulk block), `VideoMode.tsx`
(exports `useRate`; an optional `bulk` prop: the band + the tags) and `inputs/{HerPictures, OutfitRow, BackgroundPropsRows}.tsx`
(an optional `tag`) — additive, absent = the same markup; `scripts/studio-ui-golden.mts`, `docs/STUDIO.md`.

**Gates.** tsc 0 · lint 0 errors (27 old warnings) · `studio:ui-golden` 342/342 (+28, section SR4) · `wan:golden` 7/7
(`src/lib/wan/**`, `src/lib/workflows/**` untouched) · `workflows:routes-golden` 292/0 · `history:ui-golden` 90/90 ·
trending:copy 94 · shell 114 · models:page 321 · feed 286 · media 73. An offline flow script (mocked network: clips,
Prepare all, a reel's own note + its Run, one batch, the poll, Start over, reload) 21/21.

**Repins.** `studio:ui-golden` SR1 "Continue: the bulk draft" — the interim row's line 2 is SR4's now (`for Elena/Valentine ·
not prepared yet`). Nothing else.

**Strings not in the handoff.** Tags: `No note`, `Her pictures`, `Outfit: <name>`, `Background: <name>`, `Props: <labels>` /
`No props`, `Settings: 720p · 10 s`, `+2 more`. Statuses: `Failed` (decision 11), `No clip` (red), a failed Prepare `Not
prepared` in red, `By hand` (a prompt typed on its screen), `Copying the clip…` (reused). `, 1 failed` in the finished line;
`2 prompts edited by hand`; `7 reels from Saved` / `7 reels · for …`; the phone's `Inputs` · `Reels` (`Bulk panes`); the
batch's note `Bulk in the Studio · 6 reels`; the door's line 2 parts `2 finished, 4 running` · `6 written` · `1 failed`.

**Open questions.** (1) Failed reels run again only with ▶ (not in `Run the other n`); `Download n` shows once nothing is left
to run. (2) The batch's run note (above) — or none, like the single Studio run? (3) A reel's own Settings (changed on its
screen) are kept over the left pane's; on its screen they carry no `Only this reel` (the prompt pane marks them as before).
(4) Prepare all sends 3 at a time (a reload mid-queue: the unsent ones read `Not prepared` in red). (5) A reel whose clip
cannot be copied blocks Run all until it is left out.

## SR1b

Daniel (2026-10-31): "make the cards look like the character cards" — the door's layout stays (four across, the header,
Continue and Recent runs under them); each tile wears the Characters card. The picture on top (the same still, 3:4 cover at
50% 25% on `--m-tile`), then the name (14 px 600), the tile's line (12 px muted) and the takes line (11.5 px muted, at the
card's foot so the four line up); radius 2, `--m-glass`, hover `--m-glass-2`, 2 px gaps; the phone 2 across with the
Characters phone sizes. The chevron circle is gone — the whole card is the link (focus ring `--m-ink`, offset 2). The
Carousel keeps its 4 slide dots. Every word, href and `data-tile` is unchanged.

**Files.** `door/StudioDoor.tsx` (the tiles' markup: `sd-cards` / `sd-card`, `.pic` + `.body`), NEW `door/door.css` (the
values copied from characters.css, not imported), `app/(app)/studio/page.tsx` (imports door.css next to studio.css — not
from StudioDoor.tsx, because the studio golden imports that module under tsx, which cannot load CSS). studio.css: the
dead `.sd-tiles` / `.sd-tile*` rules removed (20 lines, nothing else); `scripts/studio-ui-golden.mts`.

**Gates.** tsc 0 · lint 0 errors · `studio:ui-golden` 342/342. **Repin:** the "SR1 the door rendered" case's tiles regex
`class="sd-tile"` → `class="sd-card"` (the expected hrefs unchanged), plus three pins in the same case: no chevron on a tile,
door.css imported by the door's route, door.css defines no token.

**The marks** (Daniel: "add icons for Seedance and Wan … a small logo on the card", placement B): Wan 3.0 and Seedance 2.5
show their model's logo, 16 px, before the name (`doorView` `DoorTile.mark`; `public/studio/marks/wan.png` = the Playground's
Wan mark shrunk to 64 × 64 with sharp, `seedance.svg` = lobe-icons' `bytedance-color.svg`, MIT — see
`scripts/models-pictures/logos/ATTRIBUTION.md`); Image and Carousel none; the name's text keeps its ellipsis. No repin;
one new pin ("SR1b the marks") — `studio:ui-golden` 343/343.
