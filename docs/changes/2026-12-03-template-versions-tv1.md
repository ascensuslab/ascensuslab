# TV1 · The Studio never overwrites a template's text (2026-12-03)

**What happened.** At 09:52Z Adam's login pressed "Save to template" (the link beside "edited" under the prompt box) with
the "Elena video swap WAN 3.0" template picked: one tap, no question, and the template's text since 11-27 was replaced by
the box's. Templates keep no history; the old text came back from the nightly backup
(`ascensuslab-internal/backups/2026-12-03/workflow_presets.jsonl.gz`) and was put back on Bartolic's "restore".

**Bartolic:** "the save to template needs to actually save to a new template instead of overriding whatever the template
is there … deleting or overriding templates shouldn't be this easy."

**The change.**
- `TemplatePicker`: the link is now "Save as new template": it opens the menu on the name field ("<name> 2", the picked
  template's character and engine tags filled in) and saves a NEW template. The old overwrite path is gone.
- `src/lib/studio/templates.ts`: an update renames or retags a template but never changes its text; a different prompt
  is refused (409). Delete stays behind its own button with its confirm.
