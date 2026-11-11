# 2026-11-11 · INT1: the reference slots wired together, the reviewers' follow-ups closed (Fable; one Opus agent)

**Ask.** The reference slots, direction **D · Sheet** (the handoff `design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/`
CHANGES.md). Daniel, 2026-11-11: "just finish everything urself the designer is done". Slices SL1, UI1, UI2, UI3, UI4 and UI7 were built,
reviewed and repaired one by one; this slice wires them together and does the follow-ups the reviewers left that are real and small.
Brief: `opus5-changes/2026-11-11-reference-slots/BRIEF-INT1-integration.md`. Decisions: `DECISIONS.md` in the same folder.

**What.**
1. **The lightbox on her references is UI3's.** `References.tsx` builds its set with `slotLightboxItems` (`characters/slotLightbox.ts`) in
   place of its own `refLightboxItems` + `withAddedBy`, which are deleted. So a slot or an extra opens on its no-background copy with the
   `No background` · `Original` switch, the rows Slot · Size · File · Added (· Added by in a team: the name alone), Copy id = the asset's
   uuid, and the phone's (i) sheet carries **Replace** (the lightbox's own picker: the file chosen goes to the page as a one-file drop on
   that slot, and the lightbox closes so the tile's bar shows the upload), **Move to Extras** and **Remove picture** (the page's own
   handlers). A picture is **held** — none of the three on its sheet — while a picture goes up to its slot, while a write on it is in flight,
   or while an extra is being put in its slot. The open key counts only while its picture is in the set: a removed or replaced picture
   closes the lightbox and is forgotten, so the next tap opens fresh (on the copy). The wiring is LOG-UI3's "Review repair" lines.
2. **The settings sheet has no Thumbnail row.** With slot 01 as her avatar, a thumbnail picked there showed nowhere. The row (its picker,
   its upload, its clear) and its three words are gone (DECISIONS 6). The column `characters.avatar_url` stays in the data:
   `characterAvatar` still falls back to it while 01 is empty, and `PATCH /api/characters` and the MCP still write it. This supersedes
   UI4's repair (the row drawn only while 01 was empty).
3. **⌘K's avatar** (CHANGES §8 "Her avatar (header, switcher, search) is 01's original, cropped `object-position: 50% 30%`. With no 01, the
   01 figure on `--m-tile`"). The server's character rows read her gender; a character with no avatar who is not a man leads with
   `figure: true` (`search/model.ts` Lead), and the palette and the phone search draw her 01 figure in the avatar's box (`search.css`: the
   two masks of `public/figures/01-*.webp`, top 14 %, as `.ch-avf` draws it on her pages — that sheet is not loaded on every page). A man
   with none keeps the empty tile. Every avatar lead crops at 50% 30% (a profile's square picture crops nothing).
4. **The Reviews' avatar** already follows `characterAvatar`'s rule (UI4's repair: `characterAvatarServer.ts`, shared with ⌘K) — checked,
   nothing to do.
5. **SL1's review, its last point: the add's answer keeps `added_by`.** On 01 / 08 (crowned), a replace (`placeInSlot`) and a picture
   relabelled by `settleLabel`, the later write's answer asked no `added_by`, so the add answered without it (WD1's rule is that the add
   answers with who added it). `charactersServer.withStamp` carries the insert's stamp onto those answers. The other four points (a replace
   or a swap checks the row is still in the slot, parallel adds never share a `{name} 2`, Move to Extras goes to the end of her extras, the
   copy's file check) were done in SL1's repair — checked in the code and in `slots:golden` V.
6. **One read of her per upload batch** (was one per recorded picture, plus one per batch: an 18-file drop read her 19 times). A recorded
   picture now holds its full bar until a read that began after it was recorded lands: each record notes the read number at that moment,
   and `dropDone(read)` drops only those. Before, a newer per-picture read did that job by superseding the older ones.
7. **Small follow-ups the reviewers left.**
   - **Put in a slot** clears the slot's red (CHANGES §2: "until the next try at the slot") and holds the slot (`moving`): its Options,
     its lightbox sheet, a file dropped on it, a tap on it and its number in the other extras' Put in a slot are all off until a read
     that began after the PATCH lands (UI2's repair left the mirror race open). The hold is the page's courtesy, not the guard: what
     makes a Replace in that second (or from another seat whose page is older) unable to delete the extra that moved in is the
     server's — a Replace names the picture it replaces (repair below).
   - **The ambient** blurs her avatar, else her first picture on the page (`slotsModel.ambientPicture`: a slot by number, then an extra) —
     her page and the list. CHANGES §8: "The ambient background stays. On a character with no pictures it is off."
   - **Templates**: an open template that stops showing a picture is forgotten (it no longer opens again by itself later); its File row's
     label is `SLOT_COPY.infoFile`.
   - Dead CSS removed: the settings' thumbnail rules and `.ch-dlg .s` (the dialog's line went in UI4). A stray space restored in the
     characters golden (UI1's review).
8. **package.json**: `slots:templates-golden`, `slots:cards-golden`, `slots:lightbox-golden` beside `slots:golden`.

**Repair after review (2026-11-11).** The INT1 review found the hold of item 7 incomplete and the Replace deleting by position.
- **A Replace names its picture** (finding 2). The page sent `replace: true` and the server deleted whoever held the slot when it read
  her — so a Replace from a page that still showed X in 05, after another seat (or this page a second earlier) put extra E there,
  deleted E. Now every Replace (Options › Replace, a file dropped on a filled tile, the lightbox's sheet) hands the page the id of the
  picture the person saw there (`seen`, captured when they chose — not when the picker answers), the page sends `replace: <that id>`,
  and `charactersServer.addToSlot` deletes only it: when the slot holds another by then nothing is deleted and the new picture stays
  in Extras under its label (`placed: "extras"`); an empty slot it simply takes. The page says so in a toast ("1 to Extras" ·
  "05 changed in between, so IMG_7.jpg went to Extras as Face from below 3."), also for a plain slot add that lost its slot in
  between. `POST /api/characters/assets` takes `replace` = `true`, `false` or a uuid (anything else: 400 in words). The MCP's
  `character_asset_add` keeps `replace: true` = whoever is there (its tool and docs unchanged).
- **The hold is whole** (finding 1). (a) A tile an extra is moving into takes no file and no tap (its drop handlers are not given;
  its button aria-disabled). (b) Its number is off in every extra's Put in a slot (aria-disabled, no click — the title as it is), and
  the page takes no second Put into a slot already moving. (c) The slot is let go only when a read that began after the PATCH lands —
  the PATCH notes the read number (`movedAt`), `reload` calls `letGo(my)` as it calls `dropDone(my)`; was `.finally`, which let go
  when the read had been superseded (by a write's answer or another read) while the page still drew the old picture there. A PATCH
  that did not land lets go at once; a read that was superseded gets one more read; a failed read lets go (the toast says she was
  not read; nothing else would).

**Left as built (recorded, not changed).**
- The lightbox's top bar with one picture reads `Ember` alone (no `1 / 1`), as every lightbox does (UI3's review nit; CHANGES §7 writes
  `{Character} · {i} / {total}`). `SLOT_COPY.lbMeta` stays unused by the lightbox.
- The floor dot at exactly frame 45 draws in front (UI1's review nit: the design's `cos < 0` is a floating-point accident there); the
  golden pins it.
- Two batches that overlap: when one batch's read is superseded, its bars still leave before the newer read lands (≈ one GET; UI2's review
  nit). Rarer now that only batches read.
- A template whose slot was emptied shows waiting and cannot be opened until the templates are made again (UI7's reading of CHANGES §12;
  re-making is a later slice).

**Before the push (Fable's; agents run no SQL).**
- UI4's query (who has no avatar once this ships) stands as written in `docs/changes/2026-11-11-reference-slots-ui4.md`.
- An old face can come back through `avatar_url` if a character's 01 is ever emptied (Valentine's is her copied ★ face). With the
  Thumbnail row gone it can no longer be cleared from the page — only by data (`avatar_url = null`) or the MCP.

**Files.** `src/components/characters/{References,CharacterPage,CharacterSettings,Characters,TemplatesView}.tsx`,
`src/components/characters/{slotsModel.ts, characters.css}`, `src/components/search/{SearchViews.tsx, search.css}`,
`src/lib/search/{model,server}.ts`, `src/lib/charactersServer.ts`, `package.json`; the repair also `src/lib/characters.ts` (the
client's `replace` type) and `src/app/api/characters/assets/route.ts`; the goldens `scripts/{characters-ui,team,search,slots,
slots-cards}-golden.mts`; `docs/CHARACTERS_BULK_WAN.md` ("The character page on slots", and the old avatar / thumbnail lines marked
superseded); `docs/CHANGELOG.md` (the build's entry). Migration: none (phase-cf was applied 2026-11-11 13:05:56Z).

**Repins** (each named in its file with `INT1 REPIN` and the reason):
- `characters:ui` 179 (was 178): (l) §1b the set · an extra · the lightbox on a reference · the wiring, onto `slotLightboxItems`; (m) the
  settings sheet without its Thumbnail; (p) the bar (one read per batch, `dropDone(my)`) and the moves (the Put's block); (o) the UI1 phone
  block read up to the UI2 head and (p) the UI2 CSS up to Fable's phone glue of the walk (pinned beside it). NEW: (l) the lightbox's
  handlers and held pictures.
- `team` 302: "W her references' lightbox in team mode", "W … an individual account", "W the phone", "W References' wiring".
- `search` 72 (was 71): "UI4 the avatar" (`figure: true` where no avatar). NEW: "INT1 the figure" (a man none, the suggestions too).
- `slots` 68 (was 66): NEW section I (the add's answer keeps `added_by` on every path; nobody stamped → none); the fake can answer only the
  columns asked (opt-in, that section only).
- `slots:cards` 28: F's four retired for one (no Thumbnail row for anyone); C's two ambient pins; NEW H (ambientPicture) and I (⌘K's leads
  and their CSS).
- The repair (each marked `INT1 REPAIR REPIN` / `INT1 REPAIR NEW`): `characters:ui` 181 (was 179) — "§1b the wiring" (`pick(n, null)`),
  "INT1 the lightbox's handlers" (`onAddFiles([file], n, a.id)`, `held`), "the page places by name" (`replace: it.replace`, the toast),
  "the moves and the remove" (the guard, `movedAt` / `letGo`), "References' files" (`seen`, `up || held`), "UI2 REPAIR an extra's Put"
  (`off`); NEW "a moving tile takes no drop and no tap", "an extra's Put in a slot while extras move". `slots` 73 (was 68) — S's route
  pin (`...(replace ? { replace } : {})`); NEW section P (a replace naming X while E holds the slot deletes nothing; naming the holder;
  an empty slot; the named race; the wiring).

**Gates.** See `opus5-changes/2026-11-11-reference-slots/LOG-INT1.md` for the tails: tsc 0 · lint 0 errors (the old 27 warnings) · every
golden script in package.json (carousel:golden needs a fixture under `design/` this clone lacks) · wan 7/7 byte for byte. Not run here
(Fable's): `npm run build`, the walk.
