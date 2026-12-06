# TPR1 · Studio prompt templates: see and edit the text, count only the tries that really used it (2026-12-06)

Code name TPR1 (TP1 was taken on 2026-11-13 by the three character templates).

**Ask (Adam, 12-06):** a template's prompt could not be seen in full nor edited (TV1, Bartolic 12-03, refused any text
change), and tries were filed under a template whose text they did not use: the pick stayed while the box was rewritten,
across reloads, after Claude Live wrote a prompt, after "Use again" on an edited try, and a deleted template (or a list
not read yet) stamped `edited: false`.

**Built:**
- **(a) See and edit.** The Studio picker's pencil form has a **Prompt** box with the whole text; the Templates page has
  **Edit prompt** under the text (inline textarea, Save / Cancel; ⌘↵ saves, Esc cancels). A changed text is sent with
  `rewrite: true`; the server allows a text change only with that flag (every other update with a different text is
  still 409 — no stray tap can wipe a template) and keeps the earlier text in `values.prompts: [{ prompt, until }]`
  (the last 20, each text once, the new text never among them). The page says "n earlier prompts kept".
- **(b) The stamp (Generate).** `params.studio.template` only when the box (tags in the grammar's way, spaces folded,
  trimmed) equals the template's current text or one of its earlier ones; otherwise `basedOn: { id, name }` (+
  `edited: true` when the box was changed; a deleted template / the list not read → `basedOn`, `edited: false`) — never
  counted. The pick goes when the box is emptied and when Claude Live writes the prompt. With the box changed the
  picker keeps the template as a reference, un-highlighted, with « edited · won't count for it » (hover line), Save as
  new template, Back to template (puts its text back). A deleted pick reads « deleted · won't count ». Use again / `?open=`
  bring a template back only from a try that counted (not edited; with the list read, still there and its text).
  History's note names the template only when stamped.
- **(c) Reading.** A try stamped with a template counts for it only when the stamp is not `edited`, its prompt (when
  known) is one of the template's texts, and it was not removed by hand (`values.out`). A deleted template's tries are
  hidden only when edited. The rest are "No template" tries; the strip and the Templates page show them on demand
  (**Show n edited** / Hide edited), marked "edited" / "based on <name>". Applied in `triesByTemplate`, the strip's filter,
  `templateTries` (Templates page) — `tryOfRun` now reads `edited` and `basedOn`.
- **Remove from template.** Studio: with a template filter on, Select's bar has **Remove n from template** (RemoveTries,
  the session's inline st-sesssure confirm), toast « Removed from template » · « They stay in History and All
  generations. ». Templates page: **Select**, tap tries, **Remove n from template** (asked inline). Kept as the
  template's `values.out` (tile keys, deduped, newest last, max 1000 — SR2's `withOut`), `PATCH /api/studio/templates
  { id, out: [...] }` (400 bad keys / none / > 500, 404 no such template; updated_at left as it was). Runs are never
  rewritten.

**Files:** `src/lib/studio/templatePrompts.ts` (new, the pure rules), `src/lib/studio/play.ts` (stampOf, readStudioStamp,
openedDraft, templateTries, triesByTemplate, StudioTemplate.prompts/out), `src/lib/studio/templates.ts` (rewrite flag,
prompts history, removeFromTemplate), `src/app/api/studio/templates/route.ts` (rewrite, PATCH), `src/components/studio/
play/{StudioPlay.tsx, TemplatePicker.tsx, TemplatesPage.tsx, useTemplates.ts, useStudioRuns.ts, session/RemoveTries.tsx,
play.css}`, `scripts/template-prompts-golden.mts` (new, `npm run studio:template-prompts-golden`),
`scripts/studio-play-golden.mts` (2 repins, `TPR1 REPIN`; that golden does not load on main either).

**Not changed:** picture templates (Templates source tab), the tools' TemplatesDialog, runs' own params.

**Known effect:** a try stamped before TV1 (12-03) from a template whose text was overwritten since reads as "edited"
(its prompt is not one of the template's kept texts) — Show edited lists it.

Migration: none (JSON keys in workflow_presets.values).
