# TM2 · A prompt template keeps its model (2026-12-17)

**Ask.** Bartolic (project thread "Design custom carousel prompts"): "we have the prompt … and we assign that prompt a
model … whenever we have a prompt template … we have a default model assigned to it. And obviously we should be able
to change it. So when someone makes a template, it should also attach a model to it." Built on a branch to show the UI
first; it supersedes the TN1 thread's "exact model tags" plan (never built).

**What it is.** A template can carry ONE exact model (`openai/gpt-image-2.6-sunburst/edit`, not the family "GPT
Image"). Picking the template puts its prompt in the box AND switches the Studio to that model. The model can still be
changed by hand afterwards, and the template's own model can be changed in its pencil or on /studio/templates.

- **Stored** as `values.model` on the template's `workflow_presets` row (slug `studio:prompt`). No migration. Read by
  `readTemplateModel` (a catalog-shaped id, else none). On an update: left out = kept, `""` / `null` = removed; an
  invalid id is refused ("model is a model id."). Not a prompt rewrite: no 409, the tries keep counting.
- **New templates** ("Save this prompt as a template", "Save as new template") get a Model row that starts on the
  Studio's model (or the picked template's); a template with a model saves no engine-family tags (the chips hide).
- **The menu** with a model in use: "For <exact model> · n" = the templates made for it plus those without a model whose
  family tags fit (as before), then "Other models · n" (each row tagged with its exact model). `templatesByEngine(…, model)`.
- **Picking** switches through `templateModelSwitch`: its model, unless it is already in use or not listed in this
  Studio (then a toast, the Studio stays). The `?template=` hand-off does the same when the model is the Studio's kind.
- **Picked, model changed by hand:** (TM2b) the pill dims, "Use model" beside it.
- **Pencil:** a Model row (the Studio's own `EnginePicker`, models only, compact); "Set a model" when it has none.
- **/studio/templates:** each row shows its model tag (cut with … when narrow); the detail has a Model row with the
  picker, or "Set a model" (`templateModelFor`: the first team favourite of its family tags, then that family's first
  listed model) and no Engine chips once a model is set.
- **Nested popups:** `AnchoredPop` now knows a child popup opened inside it (the Model picker inside the template
  menu), so a click in the child no longer closes the parent and Esc closes the child first.

**TM2b · simpler (Bartolic, after the first screenshots: "super confusing … put the model with an icon and the model
title … template and model should be kinda in the same space … more simplified").**
- The model is a pill everywhere (`ModelTag`: the family's mark, the model's name, its mode badge, as the Engine picker
  writes them), in the menu rows, on /studio/templates and INSIDE the Template button for the picked template.
- The menu is one list when a model is in use (this model's templates first, then the model-less ones that fit, then
  the rest); no "For <model>" header, no "Other models" fold.
- The "Made for X · Switch to it" line is gone: with another model in use the pill in the button is dimmed and a "Use
  model" button sits beside it (under it on a phone).
- The Template row no longer pushes the phone foot wider than the pane (`max-width:100%`), the pill keeps its whole
  name and the template's name is cut first.

**Not stored (follow-up if wanted):** the settings of the press (N, quality, size). A template carries its prompt and
model only.

**Files.** `lib/studio/play.ts` (type, `readTemplateModel`, `templateModelSwitch`, `templateModelFor`,
`templatesByEngine`), `lib/studio/templates.ts` (store), `api/studio/templates` (route), `useTemplates.ts`,
`TemplatePicker.tsx` (`ModelTag`, `ModelRow`), `TemplatesPage.tsx`, `composer/PromptFoot.tsx`, `StudioPlay.tsx`,
`EnginePicker.tsx` (`useEngineVersions`, `versionLabel`), `ui/AnchoredPop.tsx`, `play.css`; golden
`scripts/studio-play-golden.mts` (+4 TM2 checks, 148/148).

**Checked.** tsc 0, lint 0 errors, `wan:golden` 7/7, studio-play 148/148, template-prompts 31/31, template-tries 27,
`npm run build` clean. Logged-in walk of the local app at 1440 light + dark and 390 (the templates' models given by a
mocked list, every write intercepted, nothing saved or generated): menu, pick → switch, Made for · Switch to it, pencil
+ nested picker, new-template form, /studio/templates; console errors only the walk's own blocked writes.
