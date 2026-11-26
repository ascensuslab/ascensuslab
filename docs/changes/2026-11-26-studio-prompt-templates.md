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

## ST2b · rename, and every template with what it made (same day)

**Why.** Bartolic: "ok also need the option to rename templates, and also 'see the library' based on these prompts …
or something like that idk what would be the best way to imlmenet".

- **Rename**: a pencil beside each template in the menu opens its name in place; the Templates page has Rename too. A
  rename keeps the prompt in the box as it is.
- **/studio/templates** (`play/TemplatesPage.tsx`; the menu's last line "All templates and what they made" opens it at
  the picked one): the templates on the left with how many tries each made (a deleted one stays while its tries exist),
  the picked one on the right with its name, Rename / Delete / "Use in Studio" (`/studio?template=<id>` picks it in the
  Studio), its prompt word for word, and a grid of every try made from it (newest first, up to 1,000 tries read; an
  edited prompt is marked). A tap opens THE lightbox (← → through the grid, Template / Model / Made, Open in Studio).
  The phone: the templates as a row of chips, two tiles across.
- Reads `workflow_runs` (RLS select-own) where `params.studio.template` is set; the outputs through Blueprints'
  `useTries`. No migration, no paid run.

## ST2c · character tags (same day)

**Why.** Bartolic: "what we need rn is adding tags to templates, like some templates are good but they are also like
character specific, and also when a character is selected it should show the ones its tagged in first".

- A template can be tagged with any number of characters (none = for anyone). Stored with it: `values.characters` (ids)
  beside `values.prompt` in its `workflow_presets` row. No migration; a template from before reads as untagged.
- **The menu**: with a character picked in the Studio, her templates come first under "For <name>", the rest under
  "Other templates"; no character = one list as before. Each row names its tags in bold before the prompt's first line.
  The pencil now edits the name and the tags (character chips) together. "Save this prompt as a template" starts tagged
  with the character picked (a tap on a chip changes it).
- **/studio/templates**: a "For" row of character chips under the template's name (a tap tags or untags, saved at once);
  a filter row over the list (All · each character that has a tagged template).
- API: `POST /api/studio/templates` takes `characters` (a list of ids); an update that leaves it out keeps the tags.
- Pure parts in `src/lib/studio/play.ts`: `readTemplateCharacters` (ids, lowercased, once each, at most 30) and
  `templatesFor(list, characterId)` → `{ hers, rest }`. `studio:play-golden` 26 → 28. No paid run.

### ST2c follow-up · her face on each tag; same-prompt tries

- Bartolic: "also the character icon should appear with tag so its clear". Every tag shows the character's face picture
  (`characterAvatar`) beside her name: the menu rows, the tag chips, the Templates page's "For" row and its filter.
- Bartolic: "and aslo latest reel was generated with elena...". His newest Studio video (Nov 26, 04:30 UTC) was made
  before templates existed, with the Elena prompt typed in, so it carried no template. The Templates page now also counts
  a try with no template whose prompt is a saved template's prompt word for word (`templateTries` in `lib/studio/play.ts`;
  the lightbox says "same prompt, no template picked"). It reads every top-level Studio try (up to 1,000), not only
  stamped ones. `studio:play-golden` 28 → 29.
