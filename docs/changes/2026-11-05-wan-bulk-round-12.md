# 2026-11-05 · SR5 — Wan 3.0 bulk, round 12: for all on the left, big reels, each row adds its own pictures, back in the mode row (Fable; one Opus agent)

**Ask.** Daniel, 2026-11-05: "go on round12" — the designer's handoff of 2026-11-01 (`design/2026-10-31-saturday-studio-brief/
handoff/wan-bulk-round-12/`, CHANGES = the spec, `Bulk2*.dc.html` = the values), decided with Daniel on 2026-11-01: "we're
basically never going to be using same outfit, same background, same prop for all of them" · "I should be able to actually see
what's happening in the reel" · "I should be able to add references from this big right side" · "just make it go back in the
navigation". Brief: `opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF.md` (Fable's calls F1–F11).

**What changed.** The left pane is only what goes to every reel: `For all 7 reels` + `Her pictures, the note and the settings go to
every reel. …`, her grid (`Her page` a 24 × 24 icon button `Open her page`; `Ticked ones go to every reel, in this order. Her ★
defaults start ticked.`), the note, the settings — **Outfit, Background and Props are gone** (F1: the shared inputs never carry
them; her ★ default outfit never applies in a bulk; a bulk saved before is read with them dropped, each reel's own kept). The
header's select-all box sits left of `Reels`; the column header row is gone; the set-up line counts `3 of 7 have an outfit`. Each
reel is one tall row (`16 · 112 · 112 · 1fr · auto`, about three at 1440 × 900): the original 112 × 199 (`Original`, ▶ + its
length, the used bar over 14 s, plays on hover) · her version's slot (`lands here after Run` · `Preparing` / `writing its prompt` ·
`ready to run` · `Running` / `1:12 · about 3 min` · her video in the same chrome) · line 1 (`1 @lena.moves 0:11 · ≈ $0.67` | its
status) · References `Her pictures · for all` ∣ `This reel · only here` (its outfit, background, props — 60 × 80 with their
`@Image` tokens as the job numbers them, F2 — each with ×; `+ Outfit` / `+ Picture` → the Library) · the yellow chips · ▶ `Open ›`
× / `Put back`. **Pictures changed** (F4): a reel prepared or written whose pictures change goes stale — its paused prepared run
cancelled, its prompt kept, no tick, no ▶, Run all waits — until Prepare all / Simple prompts / its own screen write it again. **A
reel opened**: no band; the mode row reads `‹ Wan 3.0 Prime bulk` (back, the table's scroll kept) · `Reel 3 of 7` · `@lena.moves ·
0:12 · for Elena/Valentine` · `Changes here are for this reel only` · ‹ › (left-out reels skipped) — no Start over; its Outfit /
Background / Props rows are its own (never `★ her default`, no tag). Phone: round 11's rows; a reel opened = the pushed strip
`Reel 3 of 7` with ‹ ›. `Use them for all` is retired. No engine change: the batch already sent each reel's own outfit,
background and props per item (handoff open point 1 = yes).

**Files.** `src/components/studio/studioView.ts` (the bulk section + BULK_COPY: `bulkSharedOf`, `bulkRound12Of`, `bulkRefGroupsOf`,
`bulkStaleOf` / `bulkPicsSigOf`, `bulkReelNavOf`; `bulkRowOf` / `bulkViewOf` for round 12; `def` gone from the bulk's signatures;
`bulkRefsOf`, `bulkUseForAllOf`, `bulkBandOf` retired) · `useStudio.ts` (the bulk branch: `withStale` on every change, the row
actions `bulkOutfitFromLibrary` / `bulkPictureFromLibrary` / `bulkRemoveOutfit` / `bulkRemovePicture`, `bulkUseForAll` retired,
the load; her switched keeps a bulk reel's outfit; the left pane's 6-room check reads the reels' props) · `bulk/BulkMode.tsx`
(rewritten: the left, the header, the rows, the kept scroll) · `bulk/BulkBand.tsx` **deleted** · `StudioPage.tsx` (`ModeRow`'s
`reel` variant, `phoneStripOf`'s) · `VideoMode.tsx` (the bulk prop: no band, the outfit never her default, no outfit /
background / props tag) · `inputs/HerPictures.tsx` (four optional props — `pageTip`, `line`, `noFaceLine`, `addTip`; absent = the
single screen's markup, unchanged) · `studio.css` (the bulk block) · `scripts/studio-ui-golden.mts` · `docs/STUDIO.md`.
Fable's glue (one edit, BulkMode.tsx): `+ Outfit` is drawn before the reel's other pictures — it takes the outfit's place while
the reel has none (§2.3) — the agent had drawn it after them.

**Gates.** tsc 0 · lint 0 errors (27 old warnings) · `studio:ui-golden` 356/356 (was 343: SR4 28 → 20 on round 12's fixtures, SR5
+21) · `wan:golden` 7/7 + 24/24 (`src/lib/wan/**`, `src/lib/workflows/**`, the routes, the worker untouched) · progress 39 ·
media 73 · quote 80 · trending:copy 94 · workflows:routes 301 · history:ui 92 · shell 149. Walk `design/showcase/sr-round12-walk.mjs`
(CDP 9340, dev 3006): 27/27, 1440 light + dark and 390, 0 console errors; refused (never sent): the price's dry run
(`POST /api/workflows/builtin:video/run`) and `POST /api/reconcile`; only `POST /api/studio/clip` went. No build (Fable's).

**Repins** (`studio:ui-golden`, each marked "SR5 REPIN" in the file). A fresh bulk: the shared outfit `none` (F1). Own changes: her
switched keeps the reels' outfits (was: they went). `bulkOwnOf`: a Library pick is the reel's own, "none" is as for all (the
reverse of round 11's default rule). The rows: a left-out reel's length `0:12` (was `0:12 · left out`). Set up: the round-12
status line. Prepared: reel 6's `No outfit picture` chip gone. Running: Finished's sub `run 7a14` (was `0:11 · run 7a14`). The
source line of a reel opened: `@lena.moves · 0:12 · …` (was `Bulk · reel 3 of 7 · …`). The store: the reel's own outfit in its
`own`, its pictures changed after Prepare → stale, reel 6's chip gone. Retired with their cases: References in @ order (→ SR5's
groups), `Use them for all 7`, the band (→ SR5's mode row), the round-11 renders (→ SR5's renders). The numbering check now runs on
the reels' own outfits (same tokens).

**Strings not in the handoff.** `Pictures changed` + `Its pictures changed since the prompt was written. Prepare all, or Simple
prompts, writes it again.` · `about 3 min` (as a part) · `Back to the bulk, all n reels` / `Reel n of m` (as patterns) · `Picture`
(the Library's `for`) · `Take the background off reel n` · `Take <label> off reel n` · `@Image1 · Face · this reel only` (her
pictures a reel has of its own) · `Background` and a prop's label under its tile · `The original · hover plays it, muted` / `Her
version · hover plays it, muted` · kept from round 11: `No note`, `Her pictures`, `Settings: …`, `Failed`, `No clip`, `Copying the
clip…`, `By hand`.

**Open questions.** (1) A stale reel's own screen reads as a typed prompt (no `Pictures changed` line) and its Run there sends the
prompt as written — add the line there (a VideoMode change beyond the bulk prop)? (2) The Library window's context line is fixed
("Picking an outfit for …"): `+ Picture` reads "Picking an outfit for Picture" (the single screen's Props / Background pickers read
the same way today) — a verb per picker? (3) Her switched for the whole bulk keeps the reels' outfits — right? (4) A preparation in
flight when her pictures change on the left lands with the old pictures (not marked stale). (5) The door's Continue row counts a
stale reel as written (doorView unchanged — F10). (6) The bulk has still never run for real — Daniel's paid gate.

## SR6 — the Studio says less (one Opus agent, on top of SR5's tree)

**Ask.** Daniel, testing round 12 on localhost: "One thing we need to remove is her page … there's a lot of text, like, kind of
unnecessary text … her pictures, 3 of 5, from trending, Instagram, blah, blah, blah … titles of images … 'Katzu face cropped',
why do we need to show this title … it should be intuitive what goes where." Brief: `opus5-changes/2026-11-05-wan-bulk-round-12/
BRIEF-SR6-less-text.md`. The rule (Wan single, the bulk, a reel opened; Seedance draws the same VideoMode): a word that NAMES
what a picture shows or EXPLAINS a control goes — to the element's title (hover) and, where it helps, its aria-label; states,
prices, actions, the inputs the model reads and the counts one acts on stay. The strings stay in `STUDIO_COPY` / `BULK_COPY`,
each marked "SR6".

**What went, and where it moved.**
- Her pictures (`inputs/HerPictures.tsx`, the single screen and the bulk's left): `Her page ↗` and SR5's ↗ icon button — gone
  (no title; the props `herPageHref`, `pageTip`, `line` with them); the header `Her pictures · 3 of 16 in` → `Her pictures`
  (`STUDIO_COPY.herHd`); the name under each tile (`Face ★`, `Selfie · extra`, …) → the tile's title stays herGridOf's (`<file
  or name> · <label> · ★ her default`) and its aria-label is `<label>` / `<label> · @ImageN` (★ and the token stay ON the tile);
  the line under the grid (`Her ★ defaults are in. …`, the bulk's `Ticked ones go to every reel, …`) — gone; the red no-face
  line stays.
- The clip (`VideoMode` ClipSection): `From Trending · Instagram · 0:10` and `All 10 s go in. Wan 3.0 Prime takes up to 14 s.`
  — gone (the mode row's source line says where; the length is on the tile); the over-14 s line stays; Change stays.
- The outfit row (`inputs/OutfitRow.tsx`): the name and `★ her default` / `Chosen by hand in the Library.` beside the picture →
  the picture's title (`<name> · ★ her default`); the empty states keep their word (`No outfit picture`, `Her ★ default
  outfit`), their explaining line → its title.
- Background (`inputs/BackgroundPropsRows.tsx`): a picked background's name → its picture's title and alt (drawn only when it
  has no picture); `The clip’s`, `None · up to 6`, `2 of 6` and the props' label inputs stay.
- The prompt pane: the `<n> characters` count — gone; `Prepare writes it from the clip, or type your own.` — gone (the status
  block keeps `Open the workflow`); the prepared / typed / running / refused blocks stay.
- The stage: `The clip, until you run` and `Her version lands next to it when you run.` — gone (`Stage` alone until a run); the
  session strip (`This session · 0 runs`, `Your runs from this visit line up here.`) is drawn from the first run; the phone's
  dashed card `Her version lands here when you run.` → its title and aria-label (the card stays, empty).
- The price line: `480p · 10 s × $0.0612 · on your key` → `480p · 10 s · on your key` (`STUDIO_COPY.priceShort`; a quoted
  price `… · quoted on your key`; `· Run needs a prompt` stays) — priceOf's full words (pinned by `quote:golden`) are its
  title; Run carries the total.
- The bulk (`bulk/BulkMode.tsx`): the band's line `Her pictures, the note and the settings go to every reel. …` — gone; the
  length line under the settings → the Settings header's title; the set-up status line (`Add each reel’s outfit and pictures
  on its row · 1 of 4 have an outfit. …`) — not drawn (Open the workflow stays; the other states' lines stay); the groups
  `Her pictures · for all` ∣ `This reel · only here` → `For all` ∣ `This reel`, the old words their titles; the names under the
  reference tiles (`Face`, `Outfit`, a prop's label) — gone (their titles already carried them); `none yet` / `any other`
  under `+ Outfit` / `+ Picture` — gone (the titles stay); the footer `4 reels · 43 s × $0.0612 · on your key · 8 run at once`
  → `4 reels · 43 s · on your key` (after a run `… · paid on your key`).

**Decisions beyond the brief.** (1) The bulk's length line (`Length is each reel’s own, up to 14 s. …`) went to the Settings
header's title — the brief's rule, not its list. (2) The outfit row's empty states lose their explaining line too (one line per
row in every state). (3) The single screen's price line is composed in VideoMode from priceOf's seconds (priceOf and its words
untouched — `quote:golden` pins them); the bulk's footer words changed in BULK_COPY, so `bulkViewOf` drops its `rateWords` (2
lines). (4) A tile's title keeps herGridOf's order (`<name> · <label> · ★ her default`; the brief's example reads `<label> ·
<name>`) — herGridOf is outside the copy objects. (5) Left as they are (first-use states or not in the list, for Daniel's eye):
`No clip yet` + `Trending · Saved · … takes up to 14 s.`, the drop target's line, `Pick a clip first. …`, `Her pictures show here
once you pick her, …`, a left-out row's `Left out of this bulk. …`, the typed line, her version's `lands here after Run`, and
Seedance's Extras line with its `Her page` link (a Seedance-only row — the brief's "Not touched").

**Files.** `src/components/studio/{studioView.ts (STUDIO_COPY / BULK_COPY + bulkViewOf's price call), VideoMode.tsx,
inputs/HerPictures.tsx, inputs/OutfitRow.tsx, inputs/BackgroundPropsRows.tsx, bulk/BulkMode.tsx, studio.css}`,
`scripts/studio-ui-golden.mts`, `docs/STUDIO.md` ("What the Studio says"), this section; untracked: the walk
`design/showcase/sr-round12-walk.mjs`.

**Repins** (`studio:ui-golden`, each marked "SR6 REPIN" in the file, all for the removed words): F markup (the outfit row: the
name, `★ her default` / `Chosen by hand…` and the empty state's line are titles) · G filled (the price line `480p · 14 s · on
your key · Run needs a prompt`, the arithmetic its title; no before line — Open the workflow alone) · G prepared + edited (no
character count) · M the original (no wait line, `Stage` alone, no session strip before a run — one with a run) · V (a picked
background's name its picture's title) · X markup (a tile's aria-label `Expressions ★ · @Image2`, no label under it) · OS Video
rendered (the outfit's name a title, no count) · EX2 (the tile pattern allows the aria-label) · SR2 rendered ×3 (tiles,
`Her pictures` alone, no `Her page ↗`, no line under the grid; the outfit row; the before line) · SR4 set up / prepared /
finished (the footer `7 reels · 83 s · on your key`, `6 reels · 71 s · on your key`, `… · paid on your key`) · SR5 §2.1 (the
band alone, no `Her page`, no line under the grid, the length line the Settings header's title) · SR5 §2.2 + §2.3 (set up: the
status line empty, Open the workflow) · SR5 §2.3 (`For all` ∣ `This reel` titled, no name under a tile, `+ Outfit` / `+ Picture`
alone) · SR5 F6 (the reel's outfit name a title). New: section **SR6** (8 checks — the single screen, the clip, the prompt
pane and the footer, the before line, Seedance, the phone, the bulk set up / prepared / a reel opened / the phone, the files).

**Gates.** tsc 0 · lint 0 errors (27 old warnings) · `studio:ui-golden` 364/364 (was 356: 18 repinned, SR6 +8) · `wan:golden`
7/7 + 7/7 upload orders + 24/24 (`src/lib/wan/**` untouched) · progress 39 · media:ui 73 · quote 80 (unchanged — priceOf's
words are untouched) · trending:copy 94 · workflows:routes 301/0 · history:ui 92 · shell 149. No build (Fable's). Walk
`design/showcase/sr-round12-walk.mjs` (CDP 9340, the running dev server on 3006, signed in by magic link with UI_EMAIL from
the environment): **35/37**, 1440 light + dark and 390, 0 console errors; refused (never sent): the price's dry run and
`POST /api/reconcile`; only `POST /api/studio/clip` went (free copies). SR6's steps: `sr6-less-text` (the bulk and a reel
opened: `Her page` nowhere, no name line on any tile, `+ Outfit` / `+ Picture` alone, the footer `3 reels · 32 s · on your key`,
the clip `@handle` only, no count, `Stage` alone, the price `480p · 10 s · on your key` titled with the arithmetic),
`sr6-reel-dark`, `sr6-reel-390` (Inputs · Prompt · Stage — the empty dashed card with its aria-label) all green. The 2 misses
are the true single hand-off (`/studio/wan?reel=&for=`, `sr6-single` / `sr6-single-390`): its copy answered `The agency feed
didn't answer within 15 s.` in four attempts over ~20 min while the bulk's copies of the same reels went through — the agency
feed, not SR6; the single Wan screen is the same VideoMode the reel opened from the bulk draws (walked above) and is pinned by
the golden's SR6 renders. Shots `design/showcase/out/sr-round12/sr6-01…11, 17…20` (+ `sr6-12`, the feed's error), RESULT
`sr6-RESULT.json`.
