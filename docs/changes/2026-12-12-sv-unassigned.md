# SV-U — Save to Library with no model (2026-12-12, agency agent)

**Adam:** the Library's All outfits has Raw / Clean / Done for pictures with NO model (Unassigned) too.

**What was there:** the server could already file an extracted output with no link (`FromOutputsBody.characterId: null`,
RD2a — the Clean outfits auto-save uses it: the copy shows as Unassigned Clean in All outfits, its raw as Done through the
pairs / `made_from`). Only the route refused it: `readFromOutputsBody` required a UUID `character_id`.

**Change** (`src/lib/wardrobeFromOutputs.ts readFromOutputsBody`): `character_id: null` — an explicit null only — reads as
`characterId: null`, and then the path must be `clean` itself (no model → no model folder; `clean/<folder>` or `raw` → 400
badPath). A missing, empty or non-UUID `character_id` keeps today's 404. Nothing else changed: `fileOutputsToLibrary`
already skips the character read and the link for null and answers `character: null`, items with no links; made_from and
the raws' Done moves run as for the auto-save. The `badBody` / `badPath` words and the route's header say it. The Studio's
client (`wardrobe.ts saveOutputsToLibrary`) still always sends a model — unchanged.

**Gates:** `npm run outfit:golden` (C: null accepted at clean, a folder 400, missing / undefined / empty / a number 404;
E: null → no character read, no link, `character: null`) · tsc · lint · raw-done · raw-sort · clean-batch (offline) ·
wan 7/7 · build.
