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

## SR3 —

## SR4 —
