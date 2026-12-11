# DG11 · Describe & generate: the meta prompt opens in an Edit panel (2026-12-11)

**Asked (Bartolic):** "it's kind of redundant to have the whole MetaPrompt text box here. Instead, it should just be an
edit button that opens a new menu, where you actually see the full MetaPrompt. If you just want to make a new one, you
just edit it through there."

The DG9 text box and the DG10 save row leave the bar. Beside the Meta prompt chip: **Edit** → a panel over the Studio
with the full words of A, C or his template. Buttons: Use for these runs (the bar's edit, the chip says "· edited"),
Save as new template (named in place; never overwrites a template, TV1), Back to the template, Cancel / Esc.

## DG12 · "Don't show" (same PR)
**Asked:** "i should also be able to 'not display' them … basically a soft delete … it doesnt show in the little menu".
Each Meta prompt menu row (A, C and his templates) has "Don't show": the row leaves the menu, with no list of hidden
ones (his word: "just dont fucking show them"). Nothing is deleted: the ids are kept per account in one workflow_presets row (slug
`studio:describe-meta-hidden`, values `{ ids }`; lib/studio/describeMetaHidden.ts, GET/POST
/api/studio/describe/meta-hidden). A/C's menu lines no longer say what the reader sees (the ticks decide that, DG9).

## DG13 · errors name the step and the model; the try names any model (same PR)
**Asked:** "we dont know where the error is from and whats stepcheck?? … is it the metaprompt model or what"; "qwen 3.0
shows just edit … it should show just like seedream 5.5 does".
- A take the model refused (its map row skipped with the provider's words) now marks the Generate step failed (it read
  as "reused", so the run's raw `Step "swapCheck": …` showed). A failed step's line = "<model> failed: <provider's words>",
  e.g. "Generate didn't work: Nano Banana 3 Edit failed: Content violates platform security policy…"; the describe step
  names its reader the same way. The `Step "…":` prefix never shows.
- The run carries `makerName` (the catalog's name, from the Studio); `makerNameOf` falls back to the id without
  dropping vendor-less ids ("qwen-image-3.0-pro/edit" → "Qwen image 3.0 pro edit", was "edit").
- Today's failures (11:05–11:29Z) were all safety refusals at Generate: Nano Banana 3, GPT Image 2.6 Sunburst/Flare,
  Grok 2.0 Dev. Every Qwen Image 3.0 Pro run today finished.
