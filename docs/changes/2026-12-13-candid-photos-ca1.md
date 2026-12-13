# CA1 · Candid photos for every character, and Her photos' three tabs (2026-12-13)

**Why.** Bartolic, 12-13: on the character page's References tab "rename "pictures" to "references", and "templates" is
fine. We're also gonna add a new category, which is candid photos, like real photos … very good examples of photos of
her. Sometimes … generations that are good, and sometimes we're gonna import images … They will also appear in Studio
when you go to her photos. There should be tabs here to show templates, references, and her candid photos … for all the
models. We need a way to add images there easily." The selection-bar idea he dropped himself ("we should probably do
that with the right-click feature that we still want to implement"); that menu is not built here.

**What.**
- **The stored kind.** A candid photo is a `character_assets` row with role `candid` (`lib/characters.ts` `CANDID_ROLE`,
  `AssetRole`). It is never the ★, never in a slot, needs no label. The reads hand them apart: `CharacterWithAssets.candids`
  (`candidRowsOf`, `candidsOf`); `assets` (the four reference kinds) never holds one, so no job, slot, Wan build or
  switch default ever takes a candid photo as one of her references. `supabase/2026-12-13-candid-photos.sql` widens the
  role check (waits for Daniel's "apply"; until then the roles probe answers `candids: false` and the page says so
  before uploading).
- **The character page.** The switch is References · Templates · Candid photos (`SLOT_COPY.references`, was
  "Pictures"). Candid photos = `CandidPhotos.tsx`: one plain list, each photo whole at its own shape, ⋯ Download
  original · Remove photo (into the Trash, the file stays), a click → the shared Lightbox (reference mode,
  `candidLightboxItems`). Adding: Upload, a drop on the section, Add photos, or **From her generations** — a picker of her
  finished pictures (her page's Generations list: finals, no sheet builds); the server copies each one byte for byte
  into `characters/{account}/{character}/candids/<hash>.<ext>` (`copyIntoHerFolder`: S3 CopyObject with the source's
  ETag; the same picture twice → the same key → the candid photo she has). Route: `POST /api/characters/assets
  { characterId, role: "candid", url | copyFrom, name? }`.
- **The Studio.** Her photos has three tabs in its filter row: References (as before, the unslotted rows' section now
  "Other pictures") · Templates (no longer a source of its own; a kept "templates" source opens Her photos) · Candid
  photos (`herCandidGroups`, ref `candid:<id>`). The tab is kept in the browser. A click on one of her three leaves
  Templates for References. On a switch of character a candid photo in the bar becomes the new character's next candid
  photo, else it is taken out ("Elena has no candid photo"). The Add sheet's Characters tab lists "Candid photos" too.
- `References.tsx`'s menu helpers moved to `refMenu.ts` (shared with Candid photos).

**Not changed.** No selection-bar action, no right-click menu, no Lightbox button (proposed, not built). Anna's pipeline:
nothing special — her page gets the tab like every character.

**Pins.** characters-ui (r) CA1 9 new + 4 REPINs (the switch's words, `SLOT_COPY.references`, the page's add path,
`sectionFiles`); studio-source CA 4 new + 2 REPINs (the switch's words, "Other pictures"); studio-keep 3 new (candid
switch, the kept "templates" side); slots-golden 2 REPINs (the route's `AssetRole`, the roles probe).
