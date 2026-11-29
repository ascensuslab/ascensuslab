# TE1 · Prompt templates by engine in Video Studio (2026-11-29, agency agent)

**Claim:** `src/lib/studio/play.ts` (types + two pure functions), `src/lib/studio/templates.ts`,
`src/app/api/studio/templates/route.ts`, `src/lib/models/videoPicker.ts` (`familyByKey`),
`src/components/studio/play/{TemplatePicker,TemplatesPage,useTemplates,StudioPlay}.tsx`, `play.css` (a TE1 block),
`scripts/studio-play-golden.mts`.

**Ask (Adam):** his template "Elena video swap WAN 3.0" was written for Wan: with Wan as the engine it should be up
front; with Seedance (or any other engine) it must not sit among that engine's templates, but stay findable.

**Decision.**
- A template carries `values.engines`: engine FAMILY keys (`familyOf(...).key` in `videoPicker.ts`: "wan", "seedance",
  a fallback "x:<name>"…), so a Wan template serves Wan 3.0 and Wan 3.0 Prime. No tag = any engine (shown everywhere, as
  before). JSON in the existing `values` column: **no migration**. `readTemplateEngines` reads it back (lower-cased, once
  each, ≤ 10, junk dropped).
- Server: `saveTemplate` takes `engines?`; an update now **merges** into the row's `values` (it read the row first only
  when the characters were left out before) — characters or engines left out are kept, and so is any other key. So Image
  Studio and Edit, which never send engines, can't wipe them.
- Video Studio's menu (`TemplatePicker` gets `engine` = the current model's family key; Image Studio and Edit pass none
  and behave as before): **"For <Engine> · n"** = the family's own templates + the untagged ones, the picked character's
  first (`templatesByEngine`, on top of `templatesFor`), each row with its engine tag (mark + name) and character chips;
  then a collapsed **"Other engines · n"** row that opens the rest, still pickable, each showing its engine; then Save /
  All templates. "Save this prompt as a template" starts tagged with the current engine (chips under the name: Seedance,
  Wan, the current family); the pencil edits name, characters and engines.
- `/studio/templates`: each row shows its engine tag; the open template has an "Engine" chip row (any engine when none
  is on). No filter (not needed with one template today).
- Backfill: the account's only template, "Elena video swap WAN 3.0" (`f8cb8771-5fc5-43dc-9530-d6af740bdbf7`) →
  `values.engines = ["wan"]` (merge; prompt, characters and `updated_at` unchanged). No other template exists.

**Gates.** tsc 0 · lint 0 errors (46 warnings, none new) · wan:golden 7/7 · studio:play-golden 35/35 (+3 TE1) ·
edit:golden 24/24 · build clean. Walk: a throwaway stand-in page (deleted, never committed) with the real
`TemplatePicker` and fake templates, 1440 light + dark and 390: Wan, Seedance and Image modes, Other engines opened, the
pencil retagging one, a new save stamped with the engine; 0 console errors. **Not walked signed in** (no `WAN_USER` /
`WAN_PASS` on this Mac): `/studio/videos` and `/studio/templates` themselves were not opened.

**Migration?** No.
