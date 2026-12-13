# ST5 · The Studio's open Settings: no row drawn over another (2026-12-13)

**Why.** Bartolic's screenshot (GPT Image 2.6): the Shape row's second line (3:2 · 16:9 · 21:9 · 9:21) sat on the
Background row, and the Size row (4K · 1K) sat on Output format.

**Cause.** The open Settings (`composer/PromptFoot.tsx`, `.pg-settings.cp-sets.st-setsopen`) is a flex column with a
capped height (`play.css` `.st-s3 .st-setsopen`: `min(300px, 32vh)`, 34vh on a phone) that scrolls. Its rows were flex
items with the default `flex-shrink: 1` and an explicit `min-height: 28px` (`.cp-sets .pg-row`), so once a model's rows
were taller than the cap they were squeezed down to 28 px instead of the panel scrolling. Their content (a wrapped
Shape row, its Size row, a two-line label) spilled over the rows under them.

**What.** `composer.css`: `.cp-sets>*{flex:none}`. Every row keeps its own height and the panel scrolls, as it was meant
to. One rule in the shared Settings, so every plain model and every engine foot gets it. No new control, no option
added or removed; a long option list still wraps (the Shape row) or is the existing menu (`panelOf`'s `SEG_CHARS`).

**Checked.** A throwaway dev page (not committed) drew the foot's Settings for all 100 curated models with the real
components and CSS, and measured each row against the next. Before: 9 models had a row spilling (GPT Image 2.6 Sunburst
and Flare, edit and text-to-image; Nano Banana 2.1 developer ×3; Vidu Q2 Pro reference-to-video; MiniMax Speech 2.6 HD).
After: 0 at 400 px (1440, light and dark) and 0 at 360 px (390 phone). Before / after picture:
`/mnt/project-files/settings-overlap-1213/gpt-image-2.6-before-after.png`.
