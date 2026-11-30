# HP1 · Every Playground setting explains itself (2026-11-30, agency agent)

**Ask (Adam):** he does not know what settings like N, Seed or Thinking mode do, or how they change his picture. Every
setting in the Playground's model page gets a short plain-language explanation.

**Claim:** new `src/lib/models/settingHelp.ts` (the glossary, the aliases, `helpKey` / `glossaryKey` / `shortDescription`
/ `settingHelp`), new `src/components/playground/SettingHelp.tsx` (`HelpLabel`), `playground/InputsPanel.tsx` (`Setting`
takes `help`, default on in `mode="playground"`; `SeedSetting` takes `help`, the Playground passes it),
`playground/playground.css` (`.pg-help`, `.pg-help-tip`), new golden `scripts/setting-help-golden.mts`
(`npm run setting-help:golden`).

**How it opens.** The setting's label carries a dotted underline (the cue; `cursor: help`). Its tip — the label in bold,
then the help — opens on a mouse hover, on keyboard focus (the label is a focusable button: Tab; Enter / Space toggle,
Escape closes) and on a tap on phones (a second tap, a tap elsewhere, a scroll or a resize closes it). A click pins it open.
The tip is the shape tiles' tip from AR1 (`.hl-pop .st-tip`, portalled to `<body>`, above the label, below it when there is
no room), 260 px wide. No native dialog, no bare `title`. Every row kind carries it: segments, menus, numbers, text boxes,
the shape picker, the Seed. Studio, Edit and Blueprints call `Setting` / `SeedSetting` without it: unchanged.

**Content.** 62 glossary entries + 37 aliases, English, everyday words, ≤ 2 sentences + a "Best:" hint where one is clear
(seed, n, thinking mode, prompt expansion, guidance scale in the brief's words). Aliases: n = num_images = number_of_images
= batch_size; prompt_expansion = enable_prompt_expansion = prompt_optimizer = enhance_prompt = prompt_extend; guidance_scale
= cfg = cfg_scale; steps = num_inference_steps; audio = generate_audio = sound = enable_audio; aspect_ratio = ratio;
end_image = last_image … Names that mean different things by family get their own entry, worded from that schema:
`thinking` (Seedream: the prompt rewrite's thinking — Enabled careful, Disabled much faster), `enable_thinking` (Wan 3.0:
reads a File / Link, not recommended without one), `thinking_level` (Gemini / Nano Banana). A name outside the glossary
shows the schema's own description (its first two sentences, ≤ 220 characters; a decimal or "e.g." never ends one); no
description → no cue.

**Golden** `setting-help:golden` 29/29: A every visible name on 3+ of the 101 saved schemas resolves to a glossary entry
(53/53), every Playground row has help (510/510: 471 glossary, 39 schema description); B the aliases; C the fallback and
`helpKey`; D tone (≤ 2 sentences before Best:, ≤ 190 characters, no jargon words); E rendered — the Playground's Setting,
a shape row, the Seed and InputsPanel (desktop + phone: one cue per row) carry `.pg-help`; the Studio's Setting and a field
with no help stay a plain label.

**Gates.** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · setting-help 29/29 · models:page 308/308 ·
size 37/37 · studio:play 53/53. Build not run.
**Walk:** dev server on 3005 (the stale `.next/dev` moved to the scratchpad first), a throwaway public page (deleted, never
committed) rendering the real `InputsPanel` from Wan 2.7 Image Edit's saved schema; headless Chrome 1440 light: the hover tip
on Thinking mode (screenshot), mouse leave closes, a touch tap on Size opens it and a tap outside closes it, 0 console errors.
**Not verified:** a logged-in walk of the Playground; dark and 390; a real phone's tap; screen-reader wording.
**Migration?** No.
