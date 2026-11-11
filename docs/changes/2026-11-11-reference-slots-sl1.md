# 2026-11-11 · SL1 — her 18 reference slots in the data (the migration, the reads, the writers, the routes, the MCP)

**The ask (Daniel, 2026-11-10 / 11).** "drop 13 from everyone or put it in extra … so we have 18 main ones" · "just finish everything
urself the designer is done, and delete old pics like only what we discussed will go in final references" · "ok lock in and be fast".
Every character gets the same 18 numbered reference pictures (01 Face front … 18 Looking up and away — `src/lib/characterSlots.ts`).

**The decisions (Fable, `opus5-changes/2026-11-11-reference-slots/DECISIONS.md`).** M1: a slotted picture's kind follows the slot — 01
is role face with the ★, 08 role body with the ★, every other slot an extra labelled with the slot's name — so every job that takes
her main face / body takes 01 / 08 with no change (`pickAsset`, `characterToWan`, `src/lib/wan/**` untouched). One row per slot (no
"Held"). Replace deletes the old ROW (the file stays); Move to Extras keeps it. The no-background copy is a column. Her turn, height and
templates are columns on `characters`, read-only for now.

**What SL1 builds.**
- **Migration** `supabase/phase-cf-character-asset-slots.sql` + rollback (FOR DANIEL TO REVIEW AND RUN; APPLIED 2026-11-11 13:05:56Z by
  Fable on Daniel's "apply" — its APPLIED line: the backup checked first, verified after): `character_assets.slot`
  (smallint, 1–18) + `nobg_url`; `character_assets_one_slot` (unique per character and slot); a check that a slotted row has the
  slot's role and for_use 'any'; `characters.height_cm` (100–220), `turn`, `templates` (jsonb). Every existing row passes (no slot).
  The reference fingerprint is untouched.
- **Reads**: every character read and every writer's asset read asks the new columns and, before phase-cf, goes again without them
  (the phase-af idiom; `SLOTS_PART` names the columns WITH their table, so phase-ar's `for_use` / `label` and phase-cd's `added_by`
  keep their own words). `CharacterAsset.slot` / `nobg_url`, `Character.height_cm` / `turn` / `templates` (optional: absent = not
  read); `slotOfAsset(a)` is the one reading of a slot.
- **Writers** (`charactersServer.ts`, the same functions): an add with `slot` derives the kind, ★, label and use (anything else asked
  is refused in words); a filled slot → Extras as "{name} 2" unless `replace` (stored, the old row deleted, then the slot taken); a
  lost race → Extras under the next label; a slot is claimed with no ★ first, then 01 / 08 take their ★, so a race never strips a
  ★. Update `slot`: Put in a slot (a filled one swaps — CHANGES §3's "Left profile 2" example) or null = Move to Extras; a slotted
  picture's ★ / use / label changes refused. Delete: a slotted picture promotes nothing. `nobgUrl` on add / update (her folder).
  Added beyond the brief, to keep "01 / 08 hold the ★": while 01 / 08 are filled, a picture of no slot is never made the face /
  body ★ ("Slot 01 holds her main face …").
- **After the review (same day)**: the copy is read from its file as the url is (`copyPictureError`, in the cores — the route's
  POST / PATCH and the MCP's add / update alike): a PNG with its size in its header, refused in words otherwise; no size rule (the
  copy is trimmed to her — `scripts/references/import-sets.mts` — and never reaches a model). Every slot write asks the slot it
  was read in: replace deletes the old row only while it is still in the slot (`replaced` only when a row went), a swap pushes out
  only the picture still there, Put in moves only a picture in no slot (a swap whose mover went elsewhere puts the pushed-out
  picture back), Move to Extras only from its slot — a picture moved by someone else in between stays where it went and the
  answer is the row as it is now. Adds for one slot at once never share a label: each re-reads, the first stored keeps "{name} 2",
  the later ones take "… 3", "… 4" in stored order (`settleLabel`; best effort — nothing in the database keeps labels unique). A
  picture that leaves its slot goes to the end of her extras (the highest extra's sort + 1, as a new one).
- **Before phase-cf**: a slot or a copy → 409 "the slots migration is not applied yet (supabase/phase-cf-character-asset-slots.sql)",
  nothing written; `GET /api/characters/roles` gains `slots` (+ `slotsWords`) from a no-write probe (`slotsApplied`). Every
  existing body answers as before (EX1's extras words stay a 400).
- **Routes**: POST `/api/characters/assets` `+ { slot?, replace?, nobgUrl? }` (role may be left out with a slot) → `{ asset, placed,
  replaced? }`; PATCH `+ { slot?: 1–18 | null, nobgUrl? }`. Client: `addSlotAsset`, `setAssetSlot`, `setAssetCopy`.
- **MCP**: `list_characters` / `assetView` show `slot` + `nobg_url` and name the 18 slots; `character_asset_add` takes `slot` (role then
  optional), `replace`, `nobg_url` (her folder only, a PNG — its file is read) and answers `placed` / `replaced` / a `note`; `character_asset_update` takes
  `slot` (or null) and `nobg_url`; `character_asset_delete`'s words. Still 92 tools.

**Files.** `supabase/phase-cf-character-asset-slots.sql` + `-rollback.sql` · `src/lib/characters.ts` · `src/lib/charactersServer.ts` ·
`src/app/api/characters/assets/route.ts` · `src/app/api/characters/roles/route.ts` · `src/lib/mcp/tools/{manage,read}.ts` ·
`scripts/slots-golden.mts` (new) + `package.json` (`slots:golden`) · `scripts/{mcp-manage,mcp-read,team}-golden.mts` ·
`docs/CHARACTERS_BULK_WAN.md` ("Slots (SL1)") · `docs/MCP.md` · `docs/MCP_CHEATSHEET.md`. (`src/lib/characterSlots.ts` is Fable's,
read only.)

**Not in SL1.** The page (References), the Studio's pickers and their `slot is null` filters, the avatar rule, the import of the five
sets and the old rows, the copy engine, her turn and templates in the UI (DECISIONS.md "Order").

**Gates (the agent, 2026-11-11; again after the review).** tsc 0 · lint 0 errors (27 old warnings) · slots 66/66 (new; 56 before the
review, +10, 1 repin: the SQL may carry its APPLIED line) · mcp:manage 250 (was 237; +13, SL1 section) · mcp:read 299 (298; +1)
· team 302/302 (1 repin, marked `SL1 REPIN`: the add's select is a template now) · references 28/28 · wan 7/7 · characters:ui 157
· hardening 130 · cache 100 · mcp:act 114 · mcp:carousel 117 · mcp:notes 48 (92 tools) ·
workflows:nodes 287 · parity 411 · presets 151 · carousel:bulk 75 · studio:ui 369 · search 69 · trending:ui 276. (`carousel:golden`
needs `design/loop/…`, absent in this clone — not run.)

**Migration?** Yes — `phase-cf`, APPLIED 2026-11-11 13:05:56Z by Fable on Daniel's "apply" (the SQL's APPLIED line). Before it the app
ran as before and refused slots in words; that fallback stays for a stack without it (staging).
