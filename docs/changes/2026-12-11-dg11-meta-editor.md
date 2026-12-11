# DG11 · Describe & generate: the meta prompt opens in an Edit panel (2026-12-11)

**Asked (Bartolic):** "it's kind of redundant to have the whole MetaPrompt text box here. Instead, it should just be an
edit button that opens a new menu, where you actually see the full MetaPrompt. If you just want to make a new one, you
just edit it through there."

The DG9 text box and the DG10 save row leave the bar. Beside the Meta prompt chip: **Edit** → a panel over the Studio
with the full words of A, C or his template. Buttons: Use for these runs (the bar's edit, the chip says "· edited"),
Save as new template (named in place; never overwrites a template, TV1), Back to the template, Cancel / Esc.

## DG12 · "Don't show" (same PR)
**Asked:** "i should also be able to 'not display' them … basically a soft delete … it doesnt show in the little menu".
Each Meta prompt menu row (A, C and his templates) has "Don't show"; "Not shown · n" at the menu's foot lists them with
"Show". Nothing is deleted: the ids are kept per account in one workflow_presets row (slug
`studio:describe-meta-hidden`, values `{ ids }`; lib/studio/describeMetaHidden.ts, GET/POST
/api/studio/describe/meta-hidden). A/C's menu lines no longer say what the reader sees (the ticks decide that, DG9).
