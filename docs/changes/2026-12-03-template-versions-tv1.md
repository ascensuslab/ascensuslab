# TV1 · A template's text is never lost to one tap (2026-12-03)

**What happened.** At 09:52Z Adam's login pressed "Save to template" (the link beside "edited" under the prompt box) with
the "Elena video swap WAN 3.0" template picked: one tap, no question, and the template's text since 11-27 was replaced by
the box's. Templates kept no history, so the old text came back only from the nightly backup
(`ascensuslab-internal/backups/2026-12-03/workflow_presets.jsonl.gz`).

**The change.**
- `src/lib/studio/templates.ts`: an update that changes the text keeps the text it replaces in `values.history`
  (newest first, `{ prompt, until }`, at most 20). A rename or tag change leaves it as it was. No migration (jsonb).
- `TemplatePicker`: "Save to template" asks first ("Replace “name” with this prompt?" · Replace · Keep it), for that
  template and that exact edit only; after a replace the toast offers Undo, which saves the earlier text back.

Nothing else writes a template's text from the Studio (Templates page edits pass the saved text; the connector's
write_prompt writes only the prompt box).
