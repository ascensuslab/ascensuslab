# TM1 · Templates are for manual work only (2026-12-03)

**Ask (Bartolic, 07:26Z):** "template was supposed to be the feature for manual stuff, not the automatic engine stuff …
remove all templates … manually added templates should be there, and for the automatic character swap, or like describe,
right now we have the thing is already predefined, so there is nothing to choose from there."

**What changed**
- The helper templates (Templates dialog, the Prompt tool) have **no built-ins** any more. Gone from the list: Swap · Body
  match, Swap · Pose match, Motion script, Describe · a192 style, Describe · a192 style, sees her references. The list is
  the account's own hand-written templates.
- A stored `studio:helper` row that names a `builtin` (an old copy of one of those) is kept and simply not listed
  (`readHelperTemplate` marks it hidden). Production had two: "Describe" and "Describe - see ref", byte-identical to the
  code's A and C (checked 12-03 by a read-only query). No database change was needed.
- **Describe & generate**: no Instructions menu and no Templates button. Its instructions are the engine's own,
  `describeInstructions(neonRefs)` = A, or C when "DeepSeek sees the references" is ticked (his picks, unchanged).
  The press no longer reads the Templates list; settings and runs no longer carry `templateId` / `templateName`.
- **Character swap** (picture and video tries): the Template menus on the Meta prompt's Instructions and on the Swap
  prompt are gone (`tools/TemplateMenu.tsx` deleted). The words stay editable by hand; the engine's own instructions
  (`lib/characterSwap/templates.ts`) are unchanged.
- Removed with them: hide / bring back a built-in (`DELETE ?builtin`, `PATCH` on `/api/studio/helper-templates`, the
  dialog's "Deleted defaults" and "Back to the original"), the recipe calls of the Prompt tool (`recipeCall`,
  `recipeDefinition`). The Prompt tool starts with no template; a kept draft on a former built-in is cleared.
- Untouched: the Studio's prompt templates (`studio:prompt`, his three), the Carousel engine's position templates
  (`studio:carousel`, built-ins from `lib/carousel`; asked whether they stay).

**Gates:** tsc 0 · lint 0 errors · wan 7/7 · character-swap 285/285 · describe 39/39 (repinned: no template) ·
character-swap-video 223/223 · studio-play 125/125 · carousel templates 53/53 · build.
