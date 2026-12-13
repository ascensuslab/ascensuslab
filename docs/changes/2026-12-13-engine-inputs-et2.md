# ET2 · Engines without a prompt box (Motion control, Seedance creative) — 2026-12-13

**Asked (Bartolic, 12-13 10:09–10:19Z, project thread):** a small "?" beside Appeal (and Physics) that says what each
option does; Control more visible, where the template is; a Scene description tick for the grey drivers (his card pick
10:11Z); Gemini running only when the prompt said `{scene}` = "horrible design nobody is doing that"; then: "there should
not be a need to write the prompt in motion control we already have our predefined structure and we can append the
description if we want to and the structure should know which control we are using … so then theres just no need to see
the prompt, and lowkey same goes for seedance, like seedance prompt is fully written with neon right so we just have to
add stuff that neon needs to take into consideration and the style".

## What changed

**Motion control** (`custom:happywan-video`)
- The foot = Control (top row) + the **Scene description** tick and its ? (Depth map, Depth map + face, 3D previs only),
  Settings, Inputs, Generate. No prompt box, no Template button, no Reset.
- The prompt is always the engine's, written for the Control (`hwPrompt`); the bar sends none and the worker writes the
  same words (`hwRunInputs` never sends `prompt`). The Inputs popup still shows it word for word, `{scene}` marked.
- The tick alone decides Gemini 3.8 Flash's scene step: on (default) = `scene: true` and `{scene}` in the prompt; off =
  no Gemini call, the plain SETTING line. Kept in the bar's settings as `noScene` (written only when off).
- `HwSettings.prompt` / `tpl` are gone: an older draft's typed prompt or template is not read (nothing unseen is sent).
  The worker still accepts a `prompt` input (API callers) exactly as before — no worker change for Motion control.

**Seedance creative** (`custom:seedance-creative-video`)
- The bar = the clip, references, products / props / scene, **Appeal ?**, **Physics ?** (each option's line, from his
  `appealGuidance` / `physicsGuidance`), Length, the note to Neon → Settings, Inputs, Generate. No prompt box, no
  Template button, no Write.
- **Generate = ONE run** of the new system workflow "Seedance creative" (`seedance-creative-video`,
  `scVideoDefinition`, recipe `seedanceCreativeVideo`, route `POST /api/studio/seedance-creative/video`): plan → Neon
  writes → his checker → one repair if needed → final → **Seedance 2.5 Reference-to-video** with Neon's prompt and
  @Image1..N in his manifest's order (the clip never goes). Seedance's settings come from the bar (`params`, plain values
  only — `readScVideoParams`; the prompt and pictures are the run's own). The run stops before Seedance (nothing paid
  there) when Neon's prompt is empty or names a picture the bar has not (`scVideoStop`, the old Generate rule). The paid
  step is not retried. `NEON_VIDEO_ALLOWED` gains the new slug.
- The price on Generate = Seedance's quote + Neon's write estimate (`scWriteUsd`); its title names both keys.
- The Inputs popup: the pictures with tags and labels, the settings, and in place of the prompt "Gemini 4 Neon watches
  the clip and writes it during the run …" (`SentView.later` with no token; SentPop shows no "No prompt" then).
- The finished try's Used panel shows Neon's prompt: the run's `prompt` output, read once for a Seedance creative try
  whose stamp holds none (`StudioPlay` `ranId`).
- The write-only workflow `seedance-creative` and its recipe stay for runs made before; nothing starts one now. The run
  tray's old Write rows open the engine on her (no `write=` hand-off; `lib/studio/scWriteHandoff.ts` removed).

**Shared**
- `composer/PromptFoot`: `template` and `prompt` optional (no box → no grip, no Template row, the foot as tall as its
  rows); `top` = an engine's own row on top.
- ET2's earlier per-engine template scoping was dropped (engines have no templates now); the plain picker is unchanged.

## Gates
tsc 0 · lint 0 errors · build clean · goldens: happywan 37/37, seedance-creative 32 (V1–V5 new), run-tray 25/25,
studio-open 80/80, studio:play 140/140, template-prompts 31/31, character-swap 297/297, trending-ui 351/351, wan 7/7 …
feed-finals: the engines' outlines added to its rule (was 5 red on main; 1 left = voice-engine's `lipsync` step kind, not
ours). Reds on main not touched: draw 27/28, library-handoff, outfit-extraction 62/63, saved 316/317, raw-sort 1,
workflows (admin.rpc stub). Walk: a dev preview of both feet + Inputs popups, light / dark / 390, 0 console errors
(`/mnt/project-files/engine-inputs-et2/`). No paid run.
