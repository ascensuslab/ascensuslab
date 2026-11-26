# 2026-11-26 · ST2 · Studio prompt templates

**Why.** Bartolic: "in the studio, there should be a way to add prompt templates … they can even be edited a little
bit as long as that prompt template is selected and we can add and delete any amount of prompt templates, and then it
should be able to see what kind of prompt templates were outputed".

**What.**
- **Templates** (a name + a prompt) belong to the account: in team mode Daniel and Adam share one list. They are stored
  in the existing `workflow_presets` table (rows with `workflow_slug` "studio:prompt", `values` { prompt }), so there is
  no migration. `listPresets` leaves them out, so they never show as a workflow's presets. Server: `lib/studio/templates.ts`;
  route `GET/POST/DELETE /api/studio/templates`; up to 200, names ≤ 80 characters.
- **The picker** (`play/TemplatePicker.tsx`) sits above the prompt: "Template None ▾". The menu lists No template and the
  saved ones (name + first line). Each has Delete with a Delete / Keep confirm. "Save this prompt as a template" asks for
  a name. Picking one puts its text in the box word for word.
- **Edited while selected.** The template stays selected while the prompt is edited. The line beside it reads "edited ·
  Save to template · Back to template". The box is what is sent, exactly as typed (the Nov 26 prompt rule): nothing is
  added or rewritten.
- **What each template made.** A try's stamp (`params.studio`) carries `template` { id, name } and `edited`. Its note
  reads "Studio · <model> · <template>". The output header names the template. "Your tries" gets a filter row (All ·
  each template with its count · No template), so the tries made from one template show alone. A deleted template's tries
  keep its name. "Open in Studio" reopens a try with its template selected.

**Not done.** The Feed / History lightbox does not name the template yet (the generation row does not carry the stamp).
The note does, and so does the Studio.

**Goldens.** `studio:play-golden` 21 → 26 (the stamp, the ref, the note, the refusals, tries by template). Repins: 3
draft and stamp shapes gain `template` / `edited`. `workflows:golden` 288/288 (listPresets). No migration, no paid run.
