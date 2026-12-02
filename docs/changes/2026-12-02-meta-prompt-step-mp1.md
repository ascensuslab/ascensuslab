# 2026-12-02 · Character swap's Meta prompt step reads at a glance (MP1)

**Ask.** The owner, 2026-12-02 01:25Z, on a running Character swap try with Meta prompt picked: "There are two text boxes
that I can barely see … Then at the bottom, on this page, I have templates, which I don't know what this is supposed to
be … And 'write again' — this function is kind of useless … 'Uses picture,' what is... I think this needs some type of
redesign." 01:27Z: "I still want to have the freedom to go back and maybe change the prompt. Maybe even change the meta
prompt, right? Like, what goes to the guy." The redesign shown to him: "Yeah, I think this is perfect. This is what I want."

**Before.** The stage showed Neon's answer with Copy, a word count, a Template menu and a bare "Write again ≈ $0.05"; the
side column held "Sent to Neon" (numbered thumbs and a match chip) and two small scrolling boxes, "Write again asks" (the
user message) and "Its instructions" (the system prompt). The Swap step's prompt was a small side box with Edit.

**Now** — the step picked, the stage is a flow, each block with a one-line explanation, its words large and editable:
1. **Looks at** — "The pictures Gemini 4 Neon is sent", 110 px high and named under each ("The picture", "Her bust",
   "Her body"); the match in words beside them ("Body match: writes the scene with her own body").
2. **Meta prompt** — "What Gemini 4 Neon is told to do with them": one panel, two parts. **Instructions** (the system
   prompt, 2133 words for Body match) shows its first two lines; a click (or Show all) shows it whole and editable.
   **Ask** (the user message) is editable, with **Template ▾** on its row (a template replaces the Ask only; templates
   hold no instructions). Changed words are marked (`Words`).
3. **Result** — "Goes into the Swap prompt as the scene": Neon's text, editable, its word count and Copy.

Buttons appear only after a change. The meta prompt edited (or a template picked) → **Put it back** · **Write with this ≈
$0.05**: Neon alone again, with the instructions and ask as edited and the same pictures; its words land in the Result as
a draft. The button hides once written, until the meta prompt changes again. The Result edited → the Next row's **Swap
again** (the line now reads "The meta prompt's result changed. Only the swap runs again."). Nothing changed → no button.
While it runs: blocks 1 and 2 are read-only, block 3 is a "Being written" skeleton, no buttons (a cancelled try, KP2, shows
its line there instead; a failed one its reason, in plain ink). The side column keeps only
the step rows and the total. **Swap step**: the stage has a **Picture | Prompt** switch; Prompt shows "Sent with it" (the
pictures Seedream 5.5 Edit is sent, named) and the prompt, large and editable, with its Template menu and Copy; edited →
Swap again. The same flow is in the **video** try's Swap › Meta prompt and Swap › Swap.

**Fix on the way.** A video try's Meta prompt showed (and would have written again with) the *picture* swap's template:
`videoTryOf` now reads the reel's own `describe` call (the reel's words with her look, reasoning on, no instructions).
Its Template label is "Describe as her"; Instructions show only once typed, and then they are sent.

**How.** New `src/components/studio/play/swap/MetaPromptStep.tsx` (shared; the Carousel can reuse it): `MetaPromptStep`,
`SwapPromptView`, `StageSwitch`, `useMetaPrompt` (the draft and the one-step Neon call; note "Studio · Character swap ·
Meta prompt again"), `LOOK_LABELS`, `MATCH_LINES`, `sentLabels`. `lib/studio/characterSwap.ts`: `writeAgainDefinition(neon,
asked, system)` and `writeAgainAskedDefinition(asked, place, system)` send an edited system prompt; an emptied one is
dropped. `SwapTry.tsx` and `SwapVideoTry.tsx` use the component; their side boxes and Write again are gone. `Words` gains
`grow` (as tall as its words) and `readOnly`. `swap.css`: the MP1 block (flow, blocks, pictures, panel, phone rules); the
old `.cs-btns` and `.cs-system` rules removed. LB1's stage-picture clicks are untouched; the pictures in the flow open nothing.

**Gates.** `tsc` 0 · lint 0 errors on the touched files · `wan:golden` 7/7 · `character-swap:golden` 259/259 (+3 MP1:
Write with this sends the edited instructions and ask; instructions as sent or dropped when emptied; the reel's
instructions only when typed; repin: the Next row's line) · `character-swap-video:golden` 174/174 (+2 MP1: the
describe step's own call, and the reel's words before it was sent; repin: the Next row's line) · `studio:play-golden`
102/102 · `studio:source-golden` 49/49 · `system-runs:golden` 25/25 · `npm run build` clean. Walk (fake signed-in
session, every paid call blocked and none made) at 1440 light and dark, and 390: 19 screenshots, 0 console errors, no
horizontal scroll at 390. No migration; no words a model sees changed.
