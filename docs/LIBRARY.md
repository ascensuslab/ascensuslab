# Library — the team's shared references (LB1, 2026-11-04)

Daniel, 2026-11-04: "we need library for clothing / background / misc items … it's basically Saved but for other stuff that's
not content … Library should be a shared thing where we store whatever references we need" → "go". **Saved is content**
(agency reels and our own outputs, `docs/SAVED.md`); **the Library is references** — the clothes, the backgrounds, the props
and anything else a video can be made with. Brief, notes, patch: `opus5-changes/2026-11-04-library-tab/`; the log
`docs/changes/2026-11-04-library-tab-lb1.md`. Shared across the team once TM1 exists (`docs/changes/2026-11-04-team-plan.md`);
today it is one library per account.

## What it is (unchanged underneath)
The wardrobe of 2026-09-25b (`docs/CHARACTERS_BULK_WAN.md` "Wardrobe"; `src/lib/wardrobe.ts`): `wardrobe_items` rows (one
picture each, `kind` outfit · background · misc, a folder path, the R2 URL), folders = the rows' paths ∪ `wardrobe_folders`
(empty folders; the agent's carry the sparkle), labels + tags written by the agent (`docs/MCP.md` "Wardrobe labels"), a
derived one-line description (`src/lib/wardrobeDescribe.ts`). No migration, no new route: `/api/wardrobe` and
`PATCH /api/characters` (`default_outfit_id`) do everything. (LB6, 2026-11-06: the Library no longer writes or reads `default_outfit_id`
— "Cuts and Select (LB6)" below.)

## The three kinds, in Daniel's words
(LB5, 2026-11-06: the kinds are TAGS now — the chips over Pictures and the detail's kind chip; "Flat (LB5)" below. LB3 changed how the PAGE draws them — "The tree, the characters' folders and the links (LB3)" below; the pick window is as
written here.) The kinds are the three top folders. They read **Clothing** (`outfits/…`), **Backgrounds** (`backgrounds/…`) and **Misc**
(`props/…`) — display only: the paths, `kind`, `LIBRARY_TOP` and the R2 prefixes keep their words. One map,
`topFolderWord` in `src/components/library/libraryModel.ts`, used by the page and the window alike (the tree, the headings,
the Upload caption "to Clothing", the phone's folder buttons "Clothing/street", the page's crumb). Every other folder keeps
its own name ("elena", "plan 3 picks").

## The page — `/library`
`src/app/(app)/library/page.tsx` → `src/components/library/LibraryPage.tsx`. A strip tab right after Saved. Saved's shape:
- **Header** — `Library` (+ ` / Clothing / street` while a folder is open; `Library` then goes up) · `{n} pictures in {m}
  folders` (LB5: `{n} pictures` — no folder count; the crumb `Library / Pictures`, `Library / Anna Lush / Clean / gym girl`) · the search · Upload · Manage / Done; row 2 is the window's sub-header (the heading · the count; managing:
  `{n} selected` · Rename · Move to · Remove).
- **Left**: the window's tree (Everything, the folders, New folder — LB5: the ONE tree, the characters' folders then Pictures; no New
  folder at the foot) in Saved's 260 pane. **Right**: the window's grid, as
  many columns as fit; no None tile; the Upload tile last; **★ {name}** on a picture that is a character's default outfit (LB6: gone).
- **The URL**: `?folder=<path>&q=` (a folder pushes, the search rewrites in place — Saved's way). LB5: `?folder=<a character's folder>&kind=<outfit|background|misc>&q=`
  (the chip rewrites in place like the search; an old `?folder=outfits` opens Pictures with the Clothing chip, any other path Pictures · All).
- **The search** (the page's and the window's — one function, `searchPictures`): every word of the query, case aside,
  somewhere in a picture's name (its slug and its display name), its **tags** or its derived line — Daniel's rule
  (2026-10-03): the tags live in one place in the app, the search box. The folder's name alone does not match.
- **A picture's detail** (a click on a tile — the right panel, 360 px, the grid narrows; the phone: a tall sheet): the
  picture, its name (`displayNameOf`), Name (the slug Rename edits), Folder (in the words above), the derived line, the
  labels as rows (category, garments, footwear, accessories, colors, vibe, settings, season, coverage, set, quality, notes —
  only the ones present; the shape is `LABEL_SHAPE_WORDS`), the tags as words, who wears it by default, then
  **Used in** (LB2 — below), **Default for…**, **Open original** (the stored file, a new tab) and **Rename · Move to ·
  Remove** for that one picture (the window's writes; Remove takes the row into the Trash for 30 days — docs/TRASH.md; the file stays in storage). (LB6: the "who wears it"
  line and Default for… are gone.)
- **Default for…** (outfits only): a menu of the characters; choosing one makes this picture her default outfit
  (`PATCH /api/characters {id, default_outfit_id}`); choosing the one already set clears it — the character page's words,
  "No default outfit". The ★ chips read the characters' `default_outfit_id` once with the page and again after a write. (LB6: gone,
  with the ★ chips and the character page's Default outfit row.)
- **Phone (≤ 700 px)**: since NV1 (2026-11-05) the Library is a tab root under **Media** — the bar's Media sheet opens it and the
  root strip reads "Library" (until NV1 it was a pushed screen from the account menu, the Feed · Trending Hub · Saved switch
  having no room for a fourth segment at 390; the account menu's Library row stays). Below the strip: the window's sideways
  folder buttons, the search row, the sub-header with Upload ·
  Manage, the 3-across grid; Manage hides the tab bar and shows the window's bottom bar. (LB6: Manage → Select mode — the hold, the
  summary line, Trending's bottom bar.)

## References — every picture added as an input (LB2, 2026-11-04)
Daniel, 2026-11-04: "Let's say I just add a random picture to the reference on anything. That should actually go to the
library … as like references or something … just add like a folder references". Every PICTURE uploaded without a scope —
every input slot: the Studio's (her pictures, a role's picture, a prop, an extra, the Image / Carousel photo), the
Playground's media slots, the LLM page's pictures — is filed into the Library by `uploadFile` itself
(`src/lib/uploadClient.ts`; no per-site code): after the PUT, `POST /api/wardrobe { kind: "misc", folder: "props/references",
url, name, width, height }` through `addWardrobeItem` (the size read as the Library's own upload reads it —
`src/lib/imageSize.ts`). It shows as **Misc / references** (`LIBRARY_REFERENCES` in `src/lib/wardrobe.ts`; the kind stays
`misc`, no fourth kind). Awaited — the row exists before the run that uses the picture is created — but never fatal: a
filing error is one `console.warn` and the upload resolves with its URL. Clips (videos) and scoped uploads (the Characters',
the Library's own) file nothing.
- **The route** takes a picture under `uploads/{account}/…` as well as `wardrobe/{account}/…` (any other prefix, another
  account's, a foreign host → 400 "The picture must be uploaded first (its file belongs under your wardrobe or your
  uploads)."). The row keeps the `uploads/` URL — the file never moves or is copied (originals are sacred).
- **Dedupe**: a POST whose `url` already has a row for the account answers THAT row (200 `{ item }`, nothing written, the
  file not read again) — "Use again", a reuse from History file nothing twice.
- A reference skips the Library's pre-flight — any size, any picture format ("a random picture"; only a picture key's extension is checked, its size read from the file when it gives one, else the browser's); the Library's own uploads (`wardrobe/`) keep it.
- `uploaded_by` = the person (TM1's `actorOf`).

## From the Studio — an extracted outfit (SV5, 2026-12-06)
Adam: an outfit extracted from a photo is no final content — it belongs in the Library, in her Clean folder. A Studio try
whose prompt (or template name) extracts an outfit as a product shot (`src/lib/studio/outfitExtraction.ts`
`isOutfitExtraction`) gets **Save to Library** in place of Save (the try's header; Select's bar when every picked try is
one): a popover with "Library › her › Clean", her Clean folders, Save, and "Save to folders instead…" (the Saved picker).
`POST /api/wardrobe/from-outputs { urls (1–50), character_id, path }` (`src/lib/wardrobeFromOutputs.ts`): each url must be
one of the account's own generation pictures (its file under the account's prefix AND in `generations.image_urls`), else
404 and nothing is written; the file is COPIED (server-side, pinned to its ETag) to
`wardrobe/{account}/outfit/studio-<sha1 of the source key>.<ext>` — the original never moves — and recorded as kind
`outfit`, folder `outfits`, then linked to her at the path. The same output again → its row (nothing copied or recorded
twice).
SV-U (2026-12-12): `character_id: null` (explicit; missing is still 404) files it with no model at `clean` only — no link, `character: null`, Unassigned Clean in All outfits, its raws Done by made_from as for Clean outfits.

## Raw › Done (RD1, 2026-12-06)
Adam: he could not tell which raws were already extracted. Her Raw's **Done** folder = the link path `raw/done`
(`wardrobe.ts RAW_DONE_PATH`); every view above it leaves it out (`isInLinkView`): her Raw (view, count, the Studio source's
Raw) shows only what is left to do, Done is its own row "Done" under Raw. Save to Library on an outfit extraction moves the
raw photos the try was made from (found by the server from the outputs' runs; hers, at Raw or a raw folder) to Done — the
answer's `rawDone.moved [{ id, from }]`, the toast « Raw photo moved to Done » with Undo (back to `from`). The detail: **Mark
as done** in Raw, **Move back to Raw** in Done. Detail: `docs/changes/2026-12-06-rd1-raw-done.md`.

## Clean outfits (RD2a server, RD2b UI, 2026-12-07)
Adam: select Raw photos → « Clean outfits (N) » runs the account's outfit extraction template on each one ON THE SERVER,
and each result is filed by the server itself (Save to Library: the outfit into Clean, the raw to `raw/done`, the link) —
closing the browser changes nothing. `POST /api/wardrobe/clean-batch { item_ids (≤ 100), model?, template_id?,
destination?: { character_id, clean_path? } | null, dry_run? }` → dry run `{ template, model, unit_usd, total_usd, count,
skipped, missing? }` · launch `{ batch_id, count, skipped }` (skipped: `running` / `not_raw` / `not_found`). ONE batch run
(concurrency 8); each child carries the Studio stamp (History shows it) + `params.autoClean { item_id, destination }`.
Destination null → every model holding the raw in Raw (her Clean). `GET /api/wardrobe/clean-batch/active` → `{ items:
[{ item_id, state queued|running|saving|done|failed, run_id, batch_id, error?, clean_item_ids? }], batches }` (7 days;
done shown 10 min). **The auto-save** runs on Vercel (it needs the Library's server code and the outfit index cache),
never in the worker: `/active` files the finished ones after its answer (`after()`), and the minute tick catches up
anything older than 60 s. A claim (a lease of 3 min, a conditional update) makes it run once; a failed save is retried
5 times (`save_error`). Detail: `docs/changes/2026-12-07-rd2-clean-batch.md`.

**How a photo is handled (OC1, then OC2, 2026-12-07, Adam).** Each photo is one run of the system workflow
`outfit-clean` v2 (`src/lib/recipes/outfitClean.ts`, in the Trigger worker; steps keyed, so a re-entered run never pays
twice):
1. **Read** — the reader (Qwen3.8 Flash) looks at the photo and picks the template: « Outfit · Front + back » when she is
   seen from behind, « Outfit · Front » otherwise (in doubt: Front + back). It also names the bottom; micro shorts, a micro
   skirt or a mini dress is a **micro bottom**. A reader that fails → Front + back, not micro.
2. **First try** — the engine follows the bottom: a micro bottom → **GPT Image 2.6 Sunburst Edit** (medium, 1024×1536,
   moderation low, png); anything else, swimwear included → **Seedream 5.5 Edit** (1776×2368, png). Same template text
   for both.
3. **Check** — the Qwen check (a body or mannequin left, a garment changed, shoes changed, an invented item, an accessory
   kept). No length check any more (OC2).
4. **One retry, on the same engine, only on a MAJOR error** (OC4, 2026-12-08, Adam: "relaunch only on a major error; a
   small flaw I redo by hand") — when the check says the **body shows** (skin, a mannequin) or a **garment changed**, or
   the first try made no picture. Minor issues alone (shoes changed, an invented item, an accessory kept), or a "not ok"
   with no issue named, → no retry: the first try is kept as passing, the flaws said in its `reason` (« Kept; small
   flaws: shoes changed. … »). The retry is checked the same way. (CHECK gives about one false alarm in four, so OC2's
   "any issue → retry" paid a second try for nothing on many photos.)
5. **Verdict** — of the tries that made a picture, one with **no major issue** wins, then the one with **fewer issues**
   in all, a tie → the first; it is saved to Clean (the save stamps the template and engine actually used). When the
   kept try still has a major issue (both tries failed), it is saved anyway with `review: true` and why — « To check » on the raw (Done) and on its Clean
   outfit, the reason on hover. Only **no picture at all** fails the run: the photo stays in Raw (« Failed · Retry », the
   reason on hover). A check call that errors (not a "not ok") → the picture is kept, `checked: false` (« Not checked »).
   The run's outputs always carry exactly ONE picture url.

The reader is a constant in `src/lib/llm-models.ts` (`MODELS.outfitReader`). Benchmark (07/12, 23 outfits; the prompts
and results are in `_pinterest-outfits/extraction-test/judge-prompts.md` on Adam's machine, the prompts copied verbatim
into `src/lib/outfitClean/words.ts`): Qwen 23/23 on the template choice, 4/7 bad extractions caught with 5/22 false
alarms. **Why OC2:** on a real run of 10 photos, the length judge (GPT-6.1 Sol) called "longer" 6 micro bottoms out of
7 (and Seedream had lengthened micro bottoms 16 times out of 16 in the tests), so almost every micro went to GPT after a
wasted Seedream try; and 4 photos were refused, 3 of them wrongly (a good first try refused by the check). The request's
`model`, `settings` and `template_id` are accepted and ignored; the dry run adds `templates` (the pair) and `unit_max_usd`
(« ≈ $u per photo, up to $max with a retry »: ≈ = the reader + one try at the dearer engine + the check; up to = the
reader + two tries at the dearer engine + two checks — the outline prices `first` on Seedream and `retry` on GPT Image so
both are known; OC2b: each maker's estimate stand-ins are the body the recipe sends — the photo, the « Front + back »
prompt, the size, GPT's quality medium — so the key's quote prices the input tokens too; without a quote, GPT's price-list
row is the provider's reservation ceiling ($0.122528), not the bill ≈ $0.024–0.038; the member's cap (402) counts « up
to » × photos); `/active` adds each item's `view`, `engine`, `attempt`, `checked`, and (OC2) `review` + `review_reason`.
The panel's engine line: « Seedream 5.5 Edit · GPT Image 2.6 for micro shorts, micro skirts and mini dresses ». Detail:
`docs/changes/2026-12-07-oc1-outfit-auto.md` (OC1 and OC2).
**OC3 (2026-12-08, Adam).** Each try is its own generation, so All generations shows both: once the run is done, the try
it kept wears « Kept » (green dot) and the other « Not kept » (muted), bottom-right on the tile, the meaning on hover, and
the Lightbox's Info has a « Clean outfit » row (`lib/outfitClean/keptTag.ts`, `components/feed/useCleanKept.ts`: one
batched `workflow_runs` read of `outputs.clean.kept` for the page's clean runs); a failed run shows nothing. History's
tile for each photo is now the kept try (it showed the last one). The bag rule: the templates keep a bag she carries as
a separate product item to the right of the outfit, so the check flags only a bag worn, held or hanging on the clothes
(accessory kept), and a bag the photo does not show (invented item). `docs/changes/2026-12-08-oc3-kept-tag.md`.

## Raw sort (RS1, 2026-12-08)
Adam: a picture that lands in Raw but already shows the clothes alone (a product photo, a flat-lay, a ghost mannequin)
belongs in Clean, never in « Clean outfits ». Each picture is read ONCE, when it first becomes a raw: an upload into her
Raw or a link written at "raw" (never raw/done, never a picture moved back from Clean or Done), and every picture of the
agency's Telegram intake (assigned or not). The system workflow `raw-sort` (worker, Gemini 3.8 Flash, the prompt verbatim
in `lib/rawSort/words.ts`) answers `{ why, person_visible, clothes_shown }`; product = no person AND clothes shown —
anything else, a failed or unclear read included, stays Raw. The minute tick files the answer (≈ 1 min later): it is kept
on the picture (`labels.sort`, written once; a picture with one is never read again), and a product's links in Raw move
to "clean" (compare-and-set: a link someone moved meanwhile stays put; bytes and url untouched). An unassigned product
picture counts as Clean in All outfits. On the account's OpenRouter key: none → nothing, the picture stays Raw. The runs
are hidden from History (Costs still count them). « Clean outfits » skips a picked raw already sorted as a product
(« Already clean: filed in Clean, nothing generated ») and files it in Clean. Pictures already in the Library before RS1:
`POST /api/wardrobe/raw-sort { item_ids (1–100) }` sorts those still Raw and not sorted (no UI; `lib/rawSort/pick.ts`); a
labelling write in mode "set" keeps `labels.sort` and `labels.source`. `docs/changes/2026-12-08-rs1-raw-sort.md`.

## All outfits (RD1k, 2026-12-06)
Adam: one place with the outfits of ALL models. The tree's first row, **All outfits**, above Characters (the page only;
`/library?folder=all-outfits`; the phone's first folder button). Rules: `src/lib/wardrobeAllOutfits.ts` (pure); UI:
`components/library/AllOutfits.tsx` (`useAllOutfits`, wired in `LibraryPage.tsx`).
- **Which pictures** (`isOutfitItem`; RD1l, 2026-12-06 — Adam: the Raw tab showed 372 general Library pictures,
  headphones, product shots, a costume, as "Unassigned"): ONLY (1) every picture linked to a model (any link — its path is
  raw* or clean*); (2) an **unassigned Studio copy** (a Save to Library copy url `…/outfit/studio-<16 hex>.<ext>` with no
  link — an extracted outfit not given to a model yet); (3) a picture that **lost its last model link** — no link now, and
  an unlink once took one from it: the account's Trash rows that hold `wardrobe_character_items` (each "Remove from <her>"
  keeps one, `wardrobeLinks.ts trashLinks`; a deleted character's row holds her links too), read by the server
  (`wardrobeOutfitIndexServer.ts unlinked`, answered as `unlinked` by `?pairs=1`). **RI1 (2026-12-07, Adam)**:
  (2b) an **unassigned intake raw** (`…/outfit/raw-<16 hex of sha256>.<ext>` with no link — a still frame the agency's VPS
  filed through `POST /api/agency/raw-outfits`, `isRawIntakeUrl`) counts too, as **Raw · Unassigned**. General Pictures
  (kind outfit, a clothing tag, an upload never linked) stay in Pictures only. Limit: a Trash row leaves on a restore (the picture is
  linked again then) or an owner's **Delete forever** — after that the picture is no longer known as unlinked and drops
  out of All outfits (it stays in Pictures). On the real account (2026-12-06): Raw 372 → 46; 3 unlinked pictures.
  Each file appears once.
- **Status = the tab** (`outfitStatusOf`; RD1p: links only): **Clean** if any link is clean*; else **Done** if a link is
  `raw/done` (**Done ⇔ a `raw/done` link** — an extracted outfit alone no longer makes a raw Done); else **Raw**.
  Unassigned: a studio copy is Clean, anything else Raw.
  Counts on the tabs follow the filters.
- **The agency's intake (RI1, 2026-12-07)**: a machine route, no session — `POST /api/agency/raw-outfits`, `Authorization:
  Bearer <an api_tokens token>` (the MCP connector's, resolved by `mcp/auth.checkToken`), `{ image: base64 JPEG/PNG/WebP,
  name?, source_url?, note?, character? }` → the bytes as sent at `wardrobe/<account>/outfit/raw-<16 hex>.<ext>`, one row
  (outfit, `outfits`, `made_by` agent, `labels.source`), the same bytes again → that row (`already`); a model named exactly
  once → linked at `raw`. Contract and limits (Vercel's ≈ 4.5 MB body cap): `docs/changes/2026-12-07-raw-outfits-intake.md`.
- **Cards**: the picture, then the small photos of the models that have it before their names (`characterAvatar`: her
  face, else her thumbnail; her initial when none), "Unassigned" else. **Filters**: All models · each model (several at
  once, photo + name) · Unassigned (`passesFilter`: any of them).
- A click opens the usual detail panel / sheet; the box (desktop hover, always on the phone) selects; with a selection a
  click toggles; Esc clears it.
- **Assign to ▾** (the set bar; the phone's bottom bar) — the Library's popup menu, no native `<select>` or dialog: each
  model (photo + name); a `›` beside her opens her Clean folders when the selection holds a Clean picture and she has some;
  last row **+ New model** = the Characters page's own `NewCharacterDialog` (a name, Woman / Man), then the assign goes on
  with her. `assignPlanOf`: a **Clean** → her `clean` (or the folder picked); its raw(s), found through the pairs, follow to
  HER `raw/done` — only for a model RECEIVING the outfit, and only when she holds the raw nowhere or in Raw (a link
  added, or her raw link moved there; never pulled out of her Clean or Done); a **Raw** → her `raw`; a **Done** →
  `raw/done`. **AS2 (2026-12-13, Adam): the reverse follower** — a pick that sits in HER `raw/done` (or a folder under
  it) after the plan, written there or already held there, brings its clean outfit(s), found through the pairs, to her
  Clean folder (`clean`, or the one picked for her) — only a clean outfit she holds in no folder (one she sorted stays
  where it is); a pick's own path always wins over a follower (in any order); counted in the toast (`n.toClean`, « its
  clean outfit added to Clean ») and in `changes` (Undo takes it back). A Raw picture with no pair and a Clean pick are
  unchanged. The server reads the pairs whose raw OR clean is a pick. The Library's other writes to her Done — Add to /
  Move to / a drag onto her Done row, Mark as done — run the same plan on the server: `POST /api/wardrobe/links` with
  `with_clean: true` (sent by `wardrobe.ts linkWardrobeItemsFull` for a link at her Done; never by an Undo's
  `restoreLinkPaths` nor an upload) → `wardrobeAssignServer.ts followCleansOnServer` (= `assignOnServer` with the pictures
  already hers: only the clean outfits are written); the answer adds `clean_added`, `clean_changes` (Mark as done's Undo
  reverts them through `/api/wardrobe/assign/undo`) or `clean_failed` (the link stands; the toast says so).
  **Every-model rule (RD1p: only at Save to Library)**: a raw whose outfit is saved from the Studio moves to
  Done for EVERY model holding it in Raw (or a raw folder) (`wardrobeFromOutputs.ts rawDoneMovesEveryOf`, one link write
  per model; `rawDone.moved` names each move's `character`; `restoreLinkPaths` puts each back for its own model); an
  assign never moves another model's raw. Links only: assigning never copies a file. A link already at the asked path is
  not written. **Planned on the server (RD1p)**: the page sends only the picks and the models (`POST
  /api/wardrobe/assign` { item_ids, models: [{ character_id, clean_path? }] }); the server reads the links and the pairs
  as they stand, plans with the same `assignPlanOf`, writes, and answers the toast's numbers, the touched pictures' links
  and the exact `changes` (each picture × model link: `from` → `to`) (`wardrobeAssignServer.ts`,
  `wardrobeAssignDeps.ts`). The toast « Assigned to Anna » · « 2 clean · 1 raw photo moved to Done » with **Undo** = `POST
  /api/wardrobe/assign/undo` { changes }: a compare-and-set per link in the database (`wardrobeLinks.ts casRevertLinks`:
  back to `from`, removed when `from` is null, ONLY where it still sits at `to`); a link changed since is skipped and the
  toast says « N links changed since were left as they are ». Undo writes NO Trash row (an internal revert, not a
  user's unlink). The page re-reads the Library and the pairs after both. "Remove from <model>" in her folder is
  unchanged: the file stays in All outfits (Unassigned once its last link goes).
- **RD1o (2026-12-06, Adam): several models at once, no duplicates, no surprise moves.** Assign to ▾ is a multi-pick:
  each model row has a check (photo + name); one that already holds EVERY selected picture shows checked and disabled
  ("Already has all of them" on hover), one that holds some shows "has 2 of 5" (`heldCountsOf`); her Clean folder `›`
  stays per model (none chosen → her `clean`); **+ New model** creates her and checks her (the menu opens again); the
  footer **Assign to N models** runs ONE plan (`assignPlanOf(picks, items, pairs, targets[])` — the old one-model call is
  the same plan), the writes in a row, ONE toast « Assigned 5 outfits to Isa and Elena · 2 already there » and ONE Undo
  for every link it changed (any model). **A picture a model already holds, in any folder, stays where it is** (one link
  per picture and model — the table's key) and counts as "already there"; the only move of a link of hers is the
  follower rule (a raw in Raw → her `raw/done` when its outfit is assigned to her; for every model only at Save to
  Library). A raw that follows an outfit is added at her `raw/done` when she has none; one she holds in Clean or Done
  stays. **Filters drop hidden picks (RD1p)**: changing the model / Unassigned filter unselects the pictures it hides;
  an unticked model row in the multi-pick shows an empty check box.
  **Drag-select**: in Select mode a mouse drag across the cards selects them (from a selected card it unselects) — the
  grids' paint (`useHold.ts useAreaPaint`, = `usePaint` wired once on the grid); touch never paints (a drag scrolls); a
  click still toggles; the click that ends a paint is swallowed. The model folders' Select mode already had it
  (`LibraryBody.tsx` SelectTile + `usePaint`).
- **Speed** (RD1l: no bound): the pictures and their links are the page's one Library read. The raw ↔ outfit pairs come
  from ONE index of the account, `wardrobeExtractedFrom.ts buildOutfitIndex`, that the batch `GET
  /api/wardrobe/extracted-from?pairs=1` (→ `{ pairs, unlinked }`) AND both single-picture lookups (`?id=` a raw's
  outfits, `?clean=` an outfit's raw) read — one code path. It reads ALL of the account's Save to Library copies first
  (`wardrobeOutfitIndexServer.ts`: only the columns needed, every read scoped by `user_id`); a copy whose
  `made_from_checked` is true gives its raws directly (below); only when some copy is unchecked does it page by keyset
  through the generations made by a run (newest first on `(user_id, created_at desc)`, the rows of a page's last instant
  read whole), each output hashed ONCE and kept only when it names an unchecked copy, then the runs (+ batch parents)
  and the raws in parts. **The cache holds the pairs only** (RD1p: `wardrobePairsCache.ts`, per account
  `OUTFIT_INDEX_TTL_MS` 60 s, two reads at once share one build, per server instance): it changes only when a Studio copy
  is made or deleted — Save to Library ADDS its new pairs (`addOutfitPairs` → `patchOutfitIndex`; dropped instead when a
  saved copy's raws are not known), a picture or character deleted to the Trash, put back or purged drops it
  (`trash/store.ts`, `wardrobeServer.ts` plain delete); a link write (assign, unlink, raw → Done) never touches it. The
  `unlinked` list is link-derived, so it is read FRESH on each `?pairs=1`, beside the index: only the links' table of
  each Trash row (`payload->tables->0` for an unlink; a deleted character's table names first, then that one table).
  Client cache `fetchOutfitPairs` (key `wardrobe:outfit-pairs`, 5 min, under the "wardrobe:" prefix so every wardrobe
  write drops it). Measured on the real account (2026-12-06, RD1p, read-only, column not applied → every copy derived;
  7 copies, 2 287 outputs by a run, 7 pairs): generation scan 1.4 s, cold index 2.75 s, cached read 0 ms, the unlinked
  read ≈ 0.5 s.
- **made_from — the stored link** (RD1l, rewritten RD1p, prepared for Daniel): `supabase/phase-rd1l-wardrobe-made-from.sql`
  (NOT applied — FOR DANIEL TO REVIEW AND RUN) adds `wardrobe_items.made_from uuid[] not null default '{}'` (EVERY raw of
  the extraction), `made_from_checked boolean not null default false` and a GIN index on `made_from`. **No foreign key**:
  a raw deleted or put back never meets a constraint; every reader keeps only the ids that are the account's Library
  pictures now (missing and other accounts' ids ignored). Encoding: checked false = not looked at (derived at read
  time); true + `{…}` = these raws; true + `{}` = searched, none found. Feature-detected (`isMissingMadeFrom`: 42703 /
  PGRST204 naming the column): without it everything works as above. With it, Save to Library (`wardrobeFromOutputs.ts
  madeFromOf` → `writeMadeFrom`) writes each filed copy's raws (every Library picture among its output's extraction
  pictures) only where `made_from_checked` is still false; stored and derived give the same answer (the golden checks
  it); a failing write never fails the save. **Concurrent saves**: the copies are inserted with `on conflict (user_id,
  url) do nothing`; a copy another save filed first is re-read and answered as "already" (no 500). After applying: `npm
  run made-from:backfill` (dry-run: per account, checked / to fill / none found) then `-- --apply` (re-runnable; only
  unchecked rows).

## Used in — from a picture to the runs it was used in (LB2)
"… when you click on it … you can go to the video that this thing was used in." `wardrobe_uses { item_id, run_id, user_id,
used_at }` (`supabase/phase-bz-library-uses.sql`; service role only, no policies; a run or a picture removed → its uses go).
- **Written** by `createRun` (`src/lib/workflows/store.ts`, its tail) through `recordRunUses` (`src/lib/wardrobeUses.ts`):
  every string in each inserted row's `inputs` (objects and arrays, depth ≤ 8) that is a file on our storage → the
  account's `wardrobe_items` with that `url` (one `in (…)` read) → one row per (picture, run), upserted on the primary key
  (duplicates ignored) — for the parent and every child. Every run path (the Studio's Prepare and its run, the Run popover,
  the Playground's run-definition, the MCP's runs, a trend's copy run) and every Library picture (a reference, an outfit, a
  background, a prop picked from the Library). Awaited, never thrown: the table missing → one warning per process.
- **Read** by `GET /api/wardrobe/uses?id=<item>` → `{ uses: [{ runId, at, name, status }] }`, newest first, ≤ 50; `name` =
  the run's name as History shows it (`workflowRunName` in `src/lib/imageEdit/models.ts` — History's run rows read it
  too), `at` = the run's `created_at`; a batch's children whose parent is listed are left out (the parent's row stands for
  the batch; a child alone keeps its row); another account's picture → 404 "wardrobe item not found"; the table missing →
  `{ uses: [] }`.
- **Shown** in the picture's detail (the panel and the phone sheet), between the rows and the actions: **Used in**, one row a
  run — `<name> · 4 Nov` (Saved's short date) linking to `/history/<run>`; none → "Not used in a run yet" (mute). Read each
  time the open picture changes; nothing while it loads (no spinner).

## The tree, the characters' folders and the links (LB3, 2026-11-05)
Daniel, 2026-11-05: "we have to put everything in one folder … and then under everything, there's like specific like loaned,
random, lingerie … and then most importantly, we have character linked clothing … by default there's a clothing directory that is
linked to character, and then you can add from everything to those characters, and it also should display there … it should be
clear on the library page, so the model directories come first, and under them it's everything." Brief, notes:
`opus5-changes/2026-11-05-library-characters-lb3/`; the log `docs/changes/2026-11-05-library-characters-lb3.md`.
- **The page's tree** (`libraryModel.pageTree`; display only — every path and `kind` stays, the Studio's pickers, the agent's tools
  and the R2 prefixes read them): FIRST the characters, one folder each in the characters' order under a small "Characters" label —
  `?folder=character:<id>`, virtual (no path, no `wardrobe_folders` row). THEN **Everything** (the whole Library, as the root was):
  its children are Clothing's folders hoisted (`outfits/gym` shows as "gym", one level in; `outfits/agent/upscaled` keeps its
  nesting; the `outfits` folder itself has no row — it IS Everything: `?folder=outfits` opens Everything), then **Backgrounds**
  (`backgrounds/…`) and **Misc** (`props/…`) as two ordinary folders under it, then any other top folder by name. The header's
  "{n} pictures in {m} folders" counts the real folders as before; the search is unchanged, but in a character's folder it searches
  within her folder (her row stays lit). The crumb and the detail's Folder row read the page's words (`pagePathLabels`: "Library /
  gym", "Backgrounds / rooms", her name). Move to lists Everything (= `outfits`) and its children; New folder on Everything (or in her
  folder) makes `outfits/<name>`. **The pick window keeps its tree, its words and its markup byte for byte** (`library:ui-golden` (v)
  pins the three renders' sha-256 from before LB3).
- **A character's folder** = the pictures LINKED to her + her ★ default outfit (`characters.default_outfit_id`, read live — always
  counted as linked, never copied into the table). Empty → "Nothing linked yet — add from Everything." (LB6: her links only — the
  default no longer counts.)
- **The data** — `wardrobe_character_items { item_id → wardrobe_items, character_id → characters (both on delete cascade), user_id
  (the account), added_by (the person — TM1's actorOf), added_at; primary key (item_id, character_id) }`, an index on
  (user_id, character_id), RLS on with no policies (the service role — LB2's idiom): `supabase/phase-ca-library-character-links.sql`
  (rollback beside it), **applied by Fable on Daniel's "apply"**. No backfill. Before it runs the code works: the links read as none
  (every folder holds only her default), a link write answers 503 "Character folders are not set up yet — run
  supabase/phase-ca-library-character-links.sql first." (the 42P01 / PGRST205 pattern of `wardrobeUses.ts`).
- **The API** (`src/lib/wardrobeLinks.ts`; the client-safe shapes in `src/lib/wardrobe.ts`): every `GET /api/wardrobe` answer's items
  carry `characters: string[]` — the linked character ids, in the order linked (ONE read of the table for the account, paged by
  1 000); `&character=<id>` (with `?library=1` or `?kind=`) → her folder only; another account's character → 404 "character not
  found". `POST /api/wardrobe/links { item_ids (1…500), character_id, on }` (session; any person of the account — every member works
  on the team's content): the character and EVERY picture must be the account's (else 404 in words, nothing written); on → upsert
  (a link already there is kept), off → delete; → `{ items: [{ id, characters }] }` (each asked picture's links after the write).
  The MCP tools and the Studio's pickers are untouched (they never read `characters`).
- **On the page**: (a) a picture's detail — **Add to…**, a menu of the characters (the Default for… idiom) with a tick on the folders
  it is in; choosing toggles the link; her default outfit's row is ticked but shown, not a toggle ("Default outfit"); any kind of
  picture links (Default for… stays outfits only); (b) Manage with a selection — **Add to…**, the same menu (one POST per character:
  ticked when every selected picture is in her folder → unlinks them, else links them all); (c) on desktop, drag a tile (or the
  selection it is part of) onto a character's row → linked (HTML5 drag carrying `text/x-wardrobe-items`, the ids a line; the row
  lights while one is over it); (d) in her folder **Remove from <name>** unlinks (the picture stays in Everything) — the row's Remove
  is NOT offered there; her default outfit alone has no link to remove (the button is off, its title says Default for… changes it).
  The ★ chip and Default for… are as before. Each write toasts ("Added to Aria", "2 pictures removed from Aria"); a failure toasts
  "The character folder could not be changed" with the route's words. (LB6: Add to… is the phone's only; Manage became Select mode;
  the ★ chip, Default for… and the default-only row are gone.)

## Flat (LB5, 2026-11-06)
Daniel, 2026-11-06: "remove all the folders. So everything folder that should be removed completely … it should just be one folder …
everything that we already have is under that folder. And it's just added under tags … when you click on it, I should be able to see the
tags" · "the characters. They should have folder for raw and clean … raw images is just something you add, and clean is then the images
that we clean up … delete all the folders that we already have" · "raw is completely raw and never displayed in characters … under clean
we have then these personalities … different styles … Any member can add or delete folders from the clean. Also, you can add folders to
the raw, but raw is never displayed on characters" · "if you click on it on the lightbox it should show who added that image". Brief,
notes: `opus5-changes/2026-11-06-library-flat-lb5/`; the log `docs/changes/2026-11-06-library-flat-lb5.md`. This section supersedes the
tree parts of LB1 / LB3 / LB4 above (they stay as history); the data underneath is unchanged.
- **ONE tree — the page's AND the window's** (`libraryModel.libraryTree`): a small "Characters" label, then each character in the
  characters' order — **her row** (`character:<id>`, a view of her Clean), **Raw** (`character:<id>/raw`) and her raw folders
  (`…/raw/<name>`), **Clean** (`character:<id>/clean`) and her style folders (`…/clean/<name>`) — then **Pictures** (`""`, the whole
  Library, flat). 18 px a level, no collapse, the pane scrolls. No Everything, no Clothing / Backgrounds / Misc rows, no path
  subfolders, no New folder at the foot. **Paths stay data**: `folder`, `kind`, `LIBRARY_TOP`, the R2 prefixes, the MCP's folder
  arguments and `LIBRARY_REFERENCES` keep their words; the app ignores a path's depth (a reference is simply a Misc picture).
- **Pictures** opens flat; over its grid one quiet chip row — the KINDS as tags: **All · Clothing · Backgrounds · Misc** (`kind`
  outfit / background / misc; `topFolderWord`'s words). A chip filters the grid; the search (unchanged — name, tags, the derived line)
  works INSIDE the open view (a chip, her folder). The phone: the chips are the second row of buttons.
- **The kind is a settable tag**: the detail's **Tags** row starts with the kind word as a chip → **Tag as** (the three) → `PATCH
  /api/wardrobe { id, folder: LIBRARY_TOP[kind] }` (`updateWardrobeItem`: the kind follows a top folder); then the agent's tags as words,
  read-only. Manage's Move to is **Tag as** in Pictures (one PATCH per picture whose kind differs — `toRetag`). No Move to in the
  detail in Pictures.
- **Her folders = the links' paths.** `wardrobe_character_items.path` (`supabase/phase-cc-character-link-paths.sql`, rollback beside
  it; `not null default 'raw'`, the check `^(raw|clean)(/[^/]+)*$`, the update grant): **raw** (what is added — the default; every
  link of before reads raw), **clean** (what her character page shows) or a folder under either. The key stays (item, character): a
  picture sits in ONE of her folders. Her ★ default outfit without a link counts in her **Clean** (never Raw) — LB6: no longer; her
  folders are her links only. A view is DEEP (her Clean = Clean and every folder under it).
  - `GET /api/wardrobe`: items keep `characters: string[]` and gain **`paths: Record<characterId, path>`**; `&character=<id>&path=<p>` →
    her folder at that path and under it (a bad path → 400); without `path` LB3's answer (every link of hers + her default).
    `?library=1` also answers `uploaded_by` (a separate, tolerant read — never part of `WARDROBE_COLS`) and her folders' rows.
  - `POST /api/wardrobe/links { item_ids, character_id, on, path? }`: on → upserted AT the path ("raw" when absent) — a link already
    there MOVES (on conflict update: path, user_id, added_by = who put it there; added_at stays); off → deleted; the answer's items carry
    `paths`. **Before phase-cc** (the column missing — 42703 / PGRST204): every link reads raw, a raw link is written as LB3 did, any
    other path → **503 "Character folders are not set up yet — run supabase/phase-cc-character-link-paths.sql first."** (`PATHS_NOT_SET_UP`).
  - **Her empty folders** are `wardrobe_folders` rows `character:<id>/raw|clean/<name>` (no new table): `POST /api/wardrobe { createFolder:
    { path } }` with such a path — the character must be the account's (404 "character not found"; Raw / Clean themselves or another
    root → 400); `DELETE /api/wardrobe { folder }` — her row, Raw and Clean are fixed (400 FOLDER_FIXED); a folder under them goes while
    NO link of hers sits at it or under it (409 FOLDER_NOT_EMPTY otherwise), its rows and those under it, each by its exact path
    (`wardrobeLinks.ts createCharacterFolder / deleteCharacterFolder`). Any member (no role gate). `listWardrobeFolders` hides these rows
    unless asked (the Library's GET asks) — the MCP's `list_wardrobe` never sees them; `readRenameFolder` refuses a `character:` path
    with FOLDER_FIXED, `readWardrobeFolder` refuses one as a picture's folder.
- **On the page**: her row opens her Clean. A Raw / Clean row's quiet "…" → **New folder** (an inline field under it → the row above);
  a folder under them "…" → **Delete folder** (empty only — LB4's menu and confirm). **Add to…** (the detail, Manage — LB6: the phone's
  only) lists every
  character's folders flat — "Anna Lush · Clean", "Anna Lush · Clean · gym girl", "Anna Lush · Raw" … (Clean's first) — a tick on the one
  the picture sits in; another MOVES it there, the ticked one unlinks; her ★ default's Clean row is shown, not a toggle. **Drag** a tile (or
  the selection) onto ANY of her folder rows → linked / moved there (SD2 below: out of a character's folder it moves). In her folder: **Move to** (the detail and Manage) lists HER folders
  (one POST); **Remove from <name>** unlinks. The detail's **Where** row: "Pictures", or where the picture sits in hers ("Anna Lush /
  Clean / gym girl"). Drop / Upload: Pictures → the chip's kind's top ("outfits" for All), her folder → "outfits" + ONE link POST at its
  path; the overlay "Drop to upload to Anna Lush / Clean / gym girl". The empty line of her folder: "Nothing here yet."
- **Added by** (the detail, team mode only): one row "Added by | Daniel · 5 Nov" from `uploaded_by` through `team.ts saverName` +
  `saverRowOf` (the seed's live people; none / an individual account / a name not among them → no row; the rows from before TM1 have
  none). The links' `added_by` is not shown.
- **The phone** (≤ 700): row 1 = the characters (her Clean's count) and Pictures; a character open → row 2 at the top of the scroller =
  her Raw · her raw folders · Clean · her style folders (the open one lit; her row = Clean); Pictures open → row 2 = the chips. The
  sub-header: **New folder** on her Raw / Clean, **Delete folder** on an EMPTY folder of hers, each in place of the count.
- **The window** (`openLibrary`): the same tree and chips; `folder: "outfits"` → Pictures · Clothing, `"backgrounds"` → Backgrounds,
  `"props"` → Misc, one of her folders → it, any other path → Pictures · All. Her folders are pickable; the None tile, the context line,
  one click picks, Esc and the scrim as before. The "…" menus, the drag and Add to… stay the page's. `library:ui-golden` (v) pins its
  three renders anew (the tree changed).
- **Her character page** (CH1's section, `CharacterFolder.tsx`) shows her **Clean only**: a folder strip over the grid — **All** (her Clean,
  deep) · each Clean folder (LB4's "…" → Delete folder, empty only) · **New folder** (+, an inline field; any member) — the grid = the
  chosen one. Raw is never drawn or reachable there (the body's `scope`: the detail's Add to… / Move to list her Clean folders only).
  Drop / Upload / Add from the Library → the chosen folder (All → clean). Open in the Library → `/library?folder=character:<id>`.
- **The data** — `supabase/team-2026-11/12-library-flat.sql` (Daniel: "delete all the folders that we already have"; applied by Fable on
  "apply"): (1) the character-named pictures become RAW links (the 13 in `outfits/elena and valentine` → elena/valentine, the 2 in
  `props/anna` → Anna Lush; added_by Daniel; on conflict do nothing — written with the path when phase-cc is there, else without it: the
  same meaning), (2) every picture into its kind's top folder (`props/references` kept), (3) the picture folders' `wardrobe_folders` rows
  deleted (her rows stay). Rows only — never a file, never a picture.

## Cuts and Select (LB6, 2026-11-06)
Daniel, 2026-11-06, on the live LB5 Library: "Since everything now has drag and drop, I can just move them around … we don't have to do
Add to. The Add to is kind of useless now when we click on an image … And I don't know what Default is. We need to remove the default …
function … Open original is fine … Added by, I see who added it now, that's good. Just those two changes: remove Add to, and remove the
Default for — we don't really use that right now." Minutes later: "I should also be able to select multiple clothes just like on
Trending — click on one, select … select multiple and then move multiple at the same time." Brief, notes:
`opus5-changes/2026-11-06-library-cuts-lb6/`; the log `docs/changes/2026-11-06-library-cuts-lb6.md`. This section supersedes the Add
to… / Default for… / ★ / Manage parts above (they stay as history).
- **Add to… leaves the desktop.** The detail's Add to… and Manage's are gone on the desktop — a tile (or the selection) dragged onto
  any of her folder rows is the way (LB3/LB5, unchanged). **The phone keeps both** (no drag there): the detail sheet's Add to… and the
  Select bar's. Move to (her folders) and "Remove from <name>" stay everywhere; her character page's "Add from the Library" (the pick
  window) stays.
- **The default outfit leaves the UI.** No ★ chip on a tile, no "Default for" line, no Default for… menu (and no PATCH of
  `characters.default_outfit_id` from the Library), no default-only row in Add to… (`addToRow` has no `locked`); her folders are her
  LINKS only — the Library's roster carries no `default_outfit_id` and the model hands `wardrobe.ts linkPathOf` her id alone, so a
  character that still has a default never shows it in her Clean. Her character page's settings sheet loses its **Default outfit** row
  (the Library pick, its clear, the PATCH) — nothing in its place. **Dormant, not deleted:** the column, `PATCH /api/characters`, the
  Studio's OutfitRow ★, the MCP's `default_outfit` and `src/lib/*` are untouched (no UI sets a default; today none is set) —
  `docs/TO_IMPLEMENT.md` parks deleting it for good. The Remove confirm no longer mentions a default outfit.
- **The detail** keeps LB5's order: the picture · Name · Where · (Added by) · (Description) · the labels · Tags · Used in · Open
  original · Rename · (Move to · Remove from <name> in her folder | Remove); the phone adds Add to… before Open original.
- **Select like Trending (VT2) — Manage retires.** On the Library page and her character page's section (never the pick window — one
  click picks there, its Manage stays): every desktop tile carries the **hover box** (Trending's checkbox, top-left, 20 × 20; it fades
  in on hover / focus) — a click on it enters Select mode with that picture picked (Space too); the **phone's hold** (450 ms,
  `useHold`) enters it. In the mode every tile shows its box and a click / a tap toggles (the detail stays shut; entering the mode closes
  an open detail). The empty set leaves the mode (the last one unpicked, Clear, Remove …); so do Esc and Done.
  - **The bar** (`LibrarySelect.tsx`): desktop — at the right end of header row 1, after Upload (her section: the right end of her
    folder strip) — ActionSetBar's markup without its Studio verb (RULE-actions: buttons, never underlined text): the selection pill
    (Select all {n} · `{n} selected` — `· {h} hidden` when the view hides some, Trending's words — · × Clear) · the tools pill (icon
    buttons; the tooltip = the aria-label = the full words with the count): **Rename** (one selected — the tile's caption becomes the
    field) · **Tag as** (Pictures: Clothing · Backgrounds · Misc — one PATCH per picture whose kind differs) or **Move to** (her folder:
    her folders — one link POST) · **Remove** (Pictures; the confirm) or **Remove from <name>** (her folder; counts the linked ones) ·
    **Done**. Its menus hang under it. Row 2 keeps the heading · the count. The phone: `PhoneSelSummaryFrame` (`{n} selected` · Select
    all · Done) in place of the sub-header line, `PhoneSelBarFrame` at the bottom (Clear · Rename · Tag as / Move to · **Add to…** ·
    Remove / Remove from), its menu above it; the tab bar hides. Tag as, Rename and Add to… keep the mode; Move to and a drop leave it
    (the set went somewhere).
  - **The drag**: a selected tile dragged onto any of her folder rows carries the whole selection; the drop leaves the mode and its
    toast says where they went (what a drop does: SD2, below). LB6b: a drag that carries more than one picture shows
    a small stack under the cursor — the dragged tile's thumbnail in front, up to two more of the selection behind it, the count of the
    whole selection on a badge (`libraryModel.dragStackOf` → `ui/dragGhost.ts showDragStack`, shared with Saved since SD1); one picture keeps the
    browser's own ghost.
  - Manage is gone from the page and her section (the button, the sub-header's `{n} selected` line, the phone's bottom bar).
  `trending.css` styles the bar; her character page loads it with the section (the page does not import it).

## The drag moves (SD2, 2026-12-14)
Adam: select pictures, press on the selection, drag it onto a folder: they move there. Until then a drop on another character's
folder only added a link. `docs/changes/2026-12-14-sd2-library-drag-moves.md`; the rules are pure, `libraryDropModel.ts`.
- **What a drop does depends on the open view**: a folder of A → a folder of B = **move** (linked at B's path first, then unlinked
  from A, only the pictures whose link the answer confirms) · a folder of A → another folder of A = her link's path changes · Pictures
  → any folder = **added**, nothing removed. A picture with no link to A (her ★ default, one picked in another folder) is only added
  and the toast says so. Everything there already, with nothing to leave: "Already in Elena · Clean", nothing sent. The cursor says
  move or copy.
- **The toast**: "24 pictures moved to Elena · Clean", or "… added to …". A refused unlink: "24 pictures are in both Anna and Elena".
  A failed write keeps the pictures that did not move selected; dropping them again sends only what is missing.
- **Undo** (10 s) is the exact reverse: A's links come back from the Trash rows the unlink wrote (`POST /api/trash/restore`: path, who,
  when), then B's go back to what they were, by compare-and-set (`POST /api/wardrobe/assign/undo`), with the clean outfits a Done
  brought. **Not offered** when a write failed, the unlink wrote no Trash row, the clean outfits' follow failed, or the drop in her
  Raw starts the Raw sort (a raw never sorted: it may be filed in Clean a minute later).
- **The gesture** is Saved's (`useHold.ts` `dragAction`): a selected tile's picture drags the whole selection, at once or held; its
  checkbox paints; an unselected tile paints before 450 ms and drags alone after. Touch, the phone, her character page: unchanged.
- **The server's rules are unchanged.** A move to B's Raw › Done brings the clean outfit to B's Clean; A keeps hers. A moved raw or
  outfit does not bring its pair otherwise. A Clean outfits batch still running files its result with whoever holds the raw when it ends.
- The tree has no closed rows, so nothing opens under a held drag. All outfits has no drag.

## The Filters button (FL2, 2026-12-14)
Saved's button (`ui/filters/Filters.tsx`, `docs/SAVED.md`) after the search, its number = how many sections are on.
`docs/changes/2026-12-14-fl2-library-filters.md`; the rules are pure, `libraryFilterModel.ts`; the sections, `LibraryFilters.tsx`.
- **Added by** (team mode only): `uploaded_by`, several; Unknown = nobody recorded, or a person with no name any more. **Model**: several
  (in the folder of at least one: a link, as the tree counts) and "In no model's folder". **Added**: Today · Last 7 days · Last 30 days on
  `created_at`, the viewer's own days. All must hold, with the kind chip and the search.
- **Where**: the page only, desktop and phone (there, the shell's sheet). Not in the pick window nor on her character page. In a model's
  folder the Model section is not there and its part of the state is dropped; Added by and Added stay from folder to folder. **All
  outfits** keeps its own model chips and gets Added by and Added; its tabs' counts follow.
- **The URL**: `who=` · `model=` · `when=` (ids, `unknown`, `none`; `today`, `7d`, `30d`). An unknown value filters nothing. The state has
  no other home, so the browser's Back brings a filtered view back.
- **The counts**: the heading counts what is shown; the tree and the page's total count everything. Nothing left: "Nothing matches" ·
  Clear filters (the kind chip and the search too).
- **Select mode** as under a search: Select all takes what is shown; a selected picture the filters hide stays selected and the bar says
  how many are hidden. In All outfits a hidden picture leaves the selection (its rule since RD1p).
- **An upload** clears the search and the filters.

## Drag-and-drop upload (LB3)
"There should be an easy way to upload images … it should be like drag and drop … the whole thing should just be a big drag and drop."
- The WHOLE page is a drop zone for files: window listeners while `/library` is open (desktop and phone), reacting only to a drag
  whose types carry `"Files"` — a dragged tile never does, so linking never shows it. While files are over the page a quiet overlay
  covers the pane and the grid (`.libp-drop`, no pointer): **"Drop to upload to <folder>"** in the open folder's words (Everything,
  her name, "gym", Backgrounds, Misc).
- A drop runs the Upload tile's path (`useLibraryBody` `addFiles` → `uploadPictures`): pictures only (anything else skipped, one toast
  "Pictures only."); each: the size read (`src/lib/imageSize.ts`), `uploadFile` with the Library's scope for the folder's kind, `POST
  /api/wardrobe`, three at a time, the Upload tile counting "2 of 5"; Everything → `outfits` (kind outfit — Everything is the clothing
  library), a subfolder → that path, Backgrounds → `backgrounds`, Misc → `props`, a character's folder → `outfits` and then ONE link
  POST for the new pictures. The list is read once at the end. The Upload button / tile still opens the file dialog.

## Deleting a folder (LB4, 2026-11-05)
Daniel, 2026-11-05: "how do i delete a folder?" → "ok make sure i can delete a folder in the library, only if its empty tho". Brief,
notes: `opus5-changes/2026-11-05-delete-folder-lb4/`; the log `docs/changes/2026-11-05-delete-folder-lb4.md`.
- **What counts as a folder**: the pictures' paths ∪ the `wardrobe_folders` rows (each with its ancestors). A folder that holds
  pictures exists through their paths and goes by itself when the last one is moved or removed; an EMPTY folder exists only through
  its row (made with New folder, or by the agent — the sparkle; or a row deeper down: `outfits/trips/beach` makes `outfits/trips`
  appear). So deleting a folder = deleting its rows — never a picture, never a file. **Only an empty folder can be deleted**.
- **Never deleted** (`isFixedFolder` in `src/lib/wardrobe.ts`): Everything (the top, `""`), the kinds' tops (`outfits` — it IS
  Everything on the page —, Backgrounds `backgrounds`, Misc `props`: `LIBRARY_TOP`), a character's folder (`character:<id>` —
  virtual, a view of her links). `canDeleteFolder(path, items)` = not fixed AND no picture in it or under it.
- **The route**: `DELETE /api/wardrobe { folder: "<path>" }` (beside `{ id }`; session, the account's): 400 "That folder cannot be
  deleted." for a fixed one (the folder words for a non-path); 409 "The folder is not empty — move or remove its pictures first."
  while ANY picture of the account sits in it or under it — nothing changes; else the rows for the path and every path under it
  are deleted, each by its exact path → `{ ok: true, removed: <rows> }` (0 = a folder that only ever existed as its pictures'
  paths). The picture check is `wardrobe_items` on the service role (one row asked; a "*" in a name — PostgREST's LIKE wildcard —
  reads every match and compares exactly). `deleteWardrobeFolder` in `src/lib/wardrobeServer.ts`; the client's
  `deleteLibraryFolder(path)`. A picture moved in between the check and the delete keeps the folder alive through its path.
- **On the page** (desktop): every folder row of the tree but Everything, Backgrounds / Misc and the characters' carries a quiet
  **"…"** at its right (hover / focus; always on a touch screen; `data-folder-menu`) → a small menu on the popup glass with one item,
  **Delete folder** (`data-folder-delete`; the Library has no folder rename): live only while the folder (and everything under
  it) holds no picture, otherwise shown off with the title "Move or remove its pictures first." A click → the shell's confirm
  ("Delete <name>?" · "The folder goes; it holds no pictures." · Delete / Keep) → the route → the Library read again, a toast
  "<name> deleted"; the deleted folder (or one under it) open → Everything opens. A refusal toasts "The folder could not be
  deleted" with the route's words.
- **The phone**: the folder buttons have no menu, so while an EMPTY folder is open the sub-header reads `<name> · Delete folder ·
  Upload · Manage` — the button in place of the count ("0 pictures"; the line under the grid says it); the same confirm.
- **The pick window** (the Studio's pickers) gets none of it: its markup is pinned byte for byte (`library:ui-golden` (v)).

## Her folder on the Character page (CH1, 2026-11-05)
Daniel, 2026-11-05: "the character wardrobe or library … needs to be visible on the character page … any items you can also add
them through the character page … it should be exactly the same thing as in the library." Her page (`/characters/<id>`) has a
**Library** section after References: her folder (`character:<id>` — her linked pictures + her ★ default) drawn by the Library's
own parts, not a copy — `src/components/library/CharacterFolder.tsx` mounts `useLibraryData`, `useLibraryBody` (`characterFolders`,
its `nav` fixed on her folder; no tree, search or Manage drawn) and the page's detail, which moved as it was from `LibraryPage.tsx`
to `LibraryDetail.tsx` (`useLibraryDetail` + `DetailPanel`; the page mounts the same — its markup unchanged, `library:ui-golden`
120/120 untouched). A tile opens the detail as a right panel inside the section (the phone: the tall sheet), with "Remove from
<name>"; the Upload tile opens the file dialog; the whole SECTION is a drop zone for files ("Drop to upload to <name>" → `outfits`
+ the link — the page's path); **Add from the Library** opens the pick window (`openLibrary` — it picks one picture, so one at a
time, opening in Clothing) and links the choice to her (ONE `POST /api/wardrobe/links`), then reads the Library again; **Open in
the Library** → `/library?folder=character:<id>`. Its empty line: "Nothing linked yet — drop pictures here or add from the
Library." (`useLibraryBody`'s `emptyLinked`; the page keeps "… add from Everything."). Gate: `npm run characters:ui-golden` (l).

## The window — the pick
`openLibrary(...)` (`openLibrary.tsx` → `Library.tsx`) stays the one way to PICK a picture for a row or a node: the context
line "Picking an outfit for …", the None tile, one click picks and closes, Esc, the scrim. Its body is the page's:
`LibraryBody.tsx` (`useLibraryBody` — the state, the writes and the parts; each frame places them). The window's markup is
as before but for the three words (`scripts/library-ui-golden.mts`).

## What stays the agent's
Labels and tags are **read-only** in the app (Daniel's rule, 2026-10-03: the agent's tools write them — `wardrobe_label`,
`wardrobe_label_many`, `save_to_wardrobe`; the search box matches the tags). The detail shows them as rows and words — no
chips, no editor. The derived line follows the labels (AN1).

## Gates
`npm run library:ui-golden` (the window through the body, the words, the page at desktop and phone, the detail's rows, the ★
chip, Default for… → the PATCH; LB2: Used in, the scrollbar check; LB3: the page's tree, a character's folder, Add to… in the detail
and in Manage, Remove from <name>, the drag, the drop overlay, uploadPictures, the window byte for byte; LB4 (w): canDeleteFolder, the rows' "…" and its
menu, the phone's button, none in the window, deleteLibraryFolder) · `npm run
wardrobe:uses-golden` (LB2: the URL collector, recordRunUses, createRun's call, the uses route, the uploads/ rule and the dedupe,
uploadFile's filing) · `npm run wardrobe:links-golden` (LB3: the body reader, the links route on a fake database — upsert / delete,
the account check, a member, the 503 before the table — the GET's `characters` and `?character=`, the migration's shape) ·
`npm run hardening:golden` (LB3: the links route behind requireActiveUser, a storage-origin POST refused; LB4 J: DELETE { folder } behind
requireActiveUser, driven on an in-memory database — the 400 / 409 words, the rows for the path and under it removed, nothing with
pictures) ·
`npm run shell:golden` · `npm run models:page-golden` (the nine tabs) · `npm run characters:ui-golden` (CH1 (l): her folder on the
Character page through the shared parts — the detail byte for byte the page's; LB5: her Clean only, the strip, never Raw).
LB5: `library:ui-golden` — the one tree, the views and chips, the window's renders re-pinned, her folders' rows and menus, the detail's
Where / kind chip / Added by (a seeded team seed), Tag as → the PATCH, the links' paths on the client; `wardrobe:links-golden` E–G — the
path on a fake database (the move, the 503 before phase-cc, `?character=&path=`), her folders' rows (create / delete rules), the
migration and the data SQL; `hardening:golden` I / J — the 503 for PathsNotSetUp, a character folder's delete dispatched to its own rule.
LB6: `library:ui-golden` (A)–(H) — the cuts (no Add to… on the desktop detail, the phone's kept, no ★, no Default for…, links only),
the hover box, Select mode in Pictures and in her folder (the bar, the verbs, hidden counts, the menus), the phone's summary + bar + Add
to…, `selectSetOf` / `selectAllOf`, the wiring; the window's (v) sha-256 unchanged; `characters:ui-golden` (m) the settings sheet without
its Default outfit row, (n) Select mode on her section.
FL2: `library:ui-golden` (K) — the three filters, the URL there and back, the page's button; in a real browser on fake data, no server:
`scripts/library-filters-walk.mts`.

## The scrollbars (LB2)
The tree and the detail scroll with the app's hairline bar (`src/app/hairline.css`: 6 px, no track). An element rule with
`scrollbar-width:thin` makes Chrome ≥ 121 draw its own thin bar and ignore the `::-webkit-scrollbar` rules — so none is set
(Firefox gets `thin` from hairline.css' `@supports not selector(::-webkit-scrollbar)` rule).
