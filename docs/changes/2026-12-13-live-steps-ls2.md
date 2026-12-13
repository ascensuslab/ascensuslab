# LS2 · Engine tries show their steps as they happen (Motion control, Seedance creative) — 2026-12-13

**Asked (Bartolic, 12-13 12:25Z, project thread, with a screenshot of a Motion control try showing only "Sent with it"
and "Prompt: No prompt"):** "In Motion Roll [Motion control], we have too little information, whereas in Character
Shrub [Character swap], we have too much agency … what's important is that we see all the steps, we see what was used,
how, the kind of timeline of the event, what happened, what was used, and it should be in real time, so generations
don't feel like they're just stagnating … we should be able to see all the prompts, everything that was used in the
process." (His HappyWan run that morning: 17 min, 14 of them at Atlas; he had to ask whether it was stuck.)

## What changed

- **One shared list** of an engine try's steps: `components/studio/play/steps/LiveSteps.tsx` (built by the Character swap
  thread, CS3, so both engines use the very same view) with its shape in `lib/studio/liveSteps.ts` (pure). A step: a mark
  (done · pulsing amber running · grey waiting · failed), its name, one line (model · price · how long it took, or the
  live time while it runs), what it used or made (thumbs open the shared Lightbox; a video wears a play mark; names only
  on hover / in the Lightbox, no tags on tiles), what it wrote (read in place, Copy) and — new here — its settings rows.
  View and copy only: nothing edits or re-runs a step.
- **Motion control** (`custom:happywan-video`): Clip cut → (Skeleton: her pose found · her mask (SAM 3) · skeleton
  driver | Depth map · depth map fitted · face marks | 3D previs (its own prompt) · fitted) → scene description (Gemini
  3.8 Flash, its text) → **Full prompt** (exactly what HappyWan read — fixes "No prompt") → **HappyWan**: @Video1 (the
  driver, named for the Control) and her videos, @Image1… named Face, Angle, Expression, Bust, Body, More of her; its
  settings (seed -1 = Random); its price; "Generating at Atlas" with the live time while it waits there. The steps still
  to come are listed, waiting, from the start (read from the run's Control and Scene tick: `hwPlanOf` = the recipe's own
  order and readHwAsk's scene rule).
- **Seedance creative** (`custom:seedance-creative-video`): Prompt written (Gemini 4 Neon, the clip and pictures it saw)
  → Checked (passed / N problems, word count, the checker's words) → Repaired (only when the check failed; then Neon's
  first prompt shows too) → **Full prompt** → **Seedance 2.5** (its pictures in @Image order, settings, price, at Atlas).
  The plan step shows only when it fails.
- **Where:** the try's side panel. While an engine try runs the panel is open (engine · her, then the steps live); once
  it ends: Use again, engine · her, Sent with it, then the steps in place of the Prompt box. Plain models are unchanged.
  The total so far sits beside "Steps" (a model step's price from its outputs, an LLM step's from its row).

## LS3 · his first look (12:47Z)

"It's good, the timeline is good, and I like that you have prompts that you can copy. It's not very useful that you show
prompts in a very small box … there should be a prompt and then show prompt, and it should be expanded into a big
version … the most important thing is the last generation, the model that is actually used for generation … a clear
view of what's been inputted to that model … click a button from there and it will take us to that model, like,
standalone model with those inputs."
- A step's text = two lines of it, then **Show <name>** and **Copy**; Show (or a click on the lines) opens it big
  (`BigText`: a centred panel, 15 px text, word count, Copy, ×, Esc). No small scrolling box any more.
- The **model step** (`main`: HappyWan, Seedance 2.5 — Character swap's Seedream 5.5 Edit the same way) stands out
  (a panel) and holds everything that model got: its files in its own order, its prompt (Show prompt · Copy), its
  settings, and **Open in <model>**: that model on its own in the Studio's bar with exactly those inputs (`standaloneOf`:
  the prompt in the app's tags, @Image1 → @img1, @Video1 → @vid1; pictures then videos; plain settings, never the run's
  character / note / budget; her kept) — nothing runs, the Inputs popup beside Generate then shows it all.

## LS3b/LS3c: Show prompt shows its references (13:29Z)

The owner: "The show prompt, I think, should also show the references used there." The big view (BigText) lists the
step's pictures and videos above the words, numbered per kind as the prompt names them (Video 1, Image 1 …); a tap opens
the Lightbox (LS3b, built by the Character swap thread, c77e657). LS3c: a step whose media is what it MADE names other
files in its prompt, so `LiveStep.refs` (optional) overrides `media` there: the 3D previs lists the clip its @Video1 names
(its `refers`), not the previs. The 13:32Z card pick "Add references, then merge" is the merge word.

## How it reads (no extra paid call, no new route)

`steps/useRunSteps.ts`: the run's `inputs` once, then `workflow_steps` by `run_id` (indexed; RLS select-own, as
`calls.ts` / `useToolViews` read) every 3 s **only while the try runs and the tab shows**, and only the rows not settled
yet (a done step never changes); one last read when it ends, then kept for the visit (going back to a try reads nothing).
The ET2 `getRun` read of Seedance creative's prompt is gone (its prompt is its Full prompt step). The mapping is pure:
`lib/studio/runSteps.ts` (`hwLiveSteps`, `scLiveSteps`, `liveStepsOf`, `hwPlanOf`, `settingsRowsOf`, `usdOfRow`).

## Checked

`npm run live-steps:golden` 16/16 (new; O = the model step, Open in and the bar's draft it opens); repinned: `seedance-creative:golden` E3 (the try shows its steps, not the
getRun prompt), `studio-open:golden` (engine tries read their own rows, no run-view request). The mapper was run over the
real 12-13 Motion control run (depth map + face, 720p): 7 steps, $1.80 + $0.0032, HappyWan "took 15 min 3 s". Screens
`/mnt/project-files/live-steps-ls2/` (a temporary dev page rendering the real panel over that run's rows; deleted).
