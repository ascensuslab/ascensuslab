# TS1 · Templates apart from pictures (2026-11-26)

**Asked (Bartolic):** "can we separate templates and pictures in references" → "just do the split now" (the manual
template maker is skipped for now).

**What a template is.** A composed sheet of her (several views in one picture), not a single reference. Two kinds:
her made templates (`characters.templates`: Face · Faces · Bodies) and any extra whose label (else file name) says
"sheet" or "template" — "Solo sheet", "Bust-up sheet", "28 Sep sheet" (`isTemplateAsset` / `isTemplateLabel` in
`src/lib/characters.ts`). A picture in a slot never is. Renaming an extra moves it between the two groups.

**Where it shows.**
- `characterPictures` (`src/lib/blueprints/model.ts`) gives each picture a `group`; `characterPictureGroups` splits
  them. Pictures first (slots in the old order, then the other extras), templates after (made ones, then sheet extras).
  Refs are unchanged (`slot:N`, `template:key`, `url:…`), so saved blueprints and Studio tries still resolve.
- Studio: the character row is two rows, Pictures and Templates; the Add sheet's Characters tab has the same two groups.
- Blueprints: the Add sheet lists "{Name}'s pictures" then "{Name}'s templates".
- Characters › References: Pictures' Extras lists only single extras; the Templates view adds "Her sheets" under the
  made templates (same tiles and menu) with "Add a sheet" (a label typed there gets "… sheet" if it lacks the word).
- Template thumbnails are shown whole (contain, wider 4:3 tiles), never cropped.

**Goldens:** `blueprints:golden` 34/34 → new order + groups + the label rule; `characters:ui-golden` (h)/(p) repinned
(TS1) — its (j) useMadeWith miss is pre-existing on main. No migration, no worker change.
