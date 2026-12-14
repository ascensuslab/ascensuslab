# OW1 · A model's settings never carry a value it does not offer; GIF-only settings only with a GIF (2026-12-14)

**Report** (Bartolic, 14/12 11:08Z, Image Studio, GPT Image 2.6 Flare Edit, Session 6 Try 18): "This try didn't work. The
workflow is not valid, so nothing was run. inputs[6].default: the default must be one of: "auto", "1024x768", …". He added:
"there were issues before with this when trying to input from a previous generation in a standalone model, make sure this
doesn't happen".

**Cause** (checked on the run route and Atlas's live schema)
- Atlas's schema for `openai/gpt-image-2.6-flare/edit` gives `size` the default `"1024x1024"`, but its own list of sizes
  leaves 1024x1024 out. `normalizeSchema` kept the default (MU2 only dropped a bad NUMBER default), `inputFromField` put it
  in the one-step definition, and the run route's definition check refused it before any row was written. Every plain
  Flare Edit try failed this way, whatever size was picked: there is no Flare Edit run in the database at all. Live check
  of all 536 schemas: the same fault on `openai/gpt-image-2.5-flare/edit` (size) and `xai/stt-v1` (language "").
- The other "Didn't work" tiles in that session were Describe & generate runs with Flare as the maker, refused by the
  provider's safety system (not this bug).
- The carry path: a choice from an old try (Use again, Open in Studio, a template, a list the provider changed since)
  went to the run as it was (`inputsOf` sent a value not in the options unchanged), and the run refused it.

**Fix** (one rule, in four places — every plain model, the Playground too)
- `lib/models/schema.ts`: a default outside the field's options is dropped (any type, as MU2 did for numbers).
- `lib/workflows/oneStep.ts`: a select input carries a default only when it is one of its options, so a definition is
  valid even from a field list cached before this deploy.
- `components/models/modelsView.ts inputsOf`: a choice the model does not offer goes as the model's default when it offers
  that, else is left out (never a value the run refuses).
- `lib/studio/play.ts fittingSettings` (StudioPlay's `settings`): a carried choice the model does not offer is dropped
  from the page's settings, so the row shows, and Generate sends, the Studio's start (e.g. Flare Edit's 3:4 at its top
  class) instead of a stale value.

**GIF settings** (Bartolic 11:14Z: "remove it then when gif is not selected"): Atlas's schema says frame_count and
frame_duration_ms work "Only with output_format gif … Ignored for any other output format". `ONLY_WITH` in schema.ts
marks them `onlyWith: { field: "output_format", value: "gif" }` on every model that offers gif (GPT Image 2.6 Flare and
Sunburst, edit and text-to-image). While the format is anything else: no row (panelOf), not sent (inputsOf), and left out of
the provider's body (`validateInputs`, so a definition's filled default never reaches Atlas or the price). One by-name
rule (`lib/models/onlyWith.ts`), so another model with the same pair behaves the same.

**Goldens**: studio-play 143/143. New: every Studio model's one-step definition has no default outside its options; Flare
Edit's size; the carry fallback; the GIF rows / body. Repins: AP1 (the frame rows are shown with a gif), FM2 (an old
saved Wan 2.7 image-edit "1K" / "2K" was pinned as sent as saved, but the Studio's definition offers only W*H sizes, so
that run was refused "not 1K"; it now goes as the default 3:4 2K). settings-line (1 fail) and workflows-parity /
workflows-golden fail on main before this change too.
