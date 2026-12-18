# TN1 · A note on every prompt template (2026-12-17)

**Ask.** Adam, to Bartolic: "for template we should add a note section where we can add extra infos". Bartolic asked to
see the plan first (mock-ups in the project thread), then said "go".

**What it is.** A template can hold a note: the team's own words about it (the best model, sizes, what to drop in).
It is never put in the prompt box and never sent to a model, the Inputs popup or Enhance.

- **Stored** as `values.note` on the template's `workflow_presets` row (slug `studio:prompt`), at most 2,000
  characters (`TEMPLATE_LIMITS.noteMax`, `readTemplateNote`). No migration. On an update: left out = kept, blank =
  removed. A note change is not a prompt rewrite (no 409, nothing added to `values.prompts`), so the tries keep counting.
- **Written** in the picker's pencil (a Note box under the Prompt box) and in the "Save this prompt as a template"
  form; "Save as new template" copies it (`TemplatePicker` `NoteBox`).
- **Shown** as one italic line in the template's row, in full (up to six lines, the rest in its tooltip) under the
  Template button once picked (`.st-tplnote`), and on /studio/templates above the prompt with Edit note (Add note beside
  Edit prompt when it has none).
- **Not sent:** picking a template still sets the draft's `template: { id, name }` and the prompt only; the run's
  `params.studio` stamp is unchanged.

**Files.** `lib/studio/play.ts` (type, limit, reader), `lib/studio/templates.ts` (store), `api/studio/templates`
(route), `useTemplates.ts`, `TemplatePicker.tsx`, `TemplatesPage.tsx`, `play.css`.

**Checked.** tsc 0, lint 0, `npm run build` clean, `wan:golden` 7/7; a dev-only preview of the real picker at 1440
light + dark (pencil → Note box → Save → pick → the note under the button, the box = the prompt only), 0 console errors.
