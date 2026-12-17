# TR1 · Studio: Tries is gone — one press of Generate is one run — 2026-12-17

**Asked (Bartolic, 12-17 16:39Z):** "I feel like tries is kinda useless, cause we can just press generate twice instead
of clicking tries two times … If we wanna just click generate twice, we will click generate twice, so, yeah, remove
[tries]." His card tap 16:46Z: "Remove everywhere" (the engines too, not only plain models).

## What happened first (the report: "n = 1, tries 2, it did two images")

Adam's GPT Image 2.6 Sunburst Edit tries at 16:28:23–25Z (Katzu, N = 1, Quality medium, 768×1024): four runs, one
picture each, each billed by Atlas ($0.0238–0.0239, $0.0955 in all; `charge_status` per job). The Trigger wakes show two
presses about a second apart: the fourth run's row was written before the third run's wake had answered, which one
press (its tries sent one after the other, each awaited) cannot do. So 2 presses × Tries 2 × N 1 = 4 pictures: Tries
did what it was built to do (Generate pressed again), which is why he removed it.

## What changed

- `lib/studio/play.ts`: `StudioDraft.tries` and `TRIES` are gone; `newDraft` has no tries; `readDraft` drops the Tries a
  page kept before today.
- `StudioPlay.tsx`: a plain model's Generate starts ONE run (the loop is gone); the price on Generate and its hover
  lines are one try's; the foot's left slot is empty (`left={null}`, as Motion control's). Claude's view of the Studio
  (`liveState`, `lib/studio/live.ts`, `lib/mcp/studio.ts` get_studio) no longer carries `tries`.
- The engines: Character swap / Pose control (`SwapFoot`, `useSwapPress`), Describe & generate, Krea 2, Qwen 2.1 and
  the video Character swap (switched off) lose their Tries row; each press sends one take per run (the bodies' `tries: 1`,
  their prices and hover lines at one take). Their takes in one run shared one written prompt and one map; a second
  picture is now a second press, which writes its own prompt and makes its own map (a few cents more).
  "Generate 3" still counts the runs of a bulk press (one per picture, per Control picked).
- Not changed: the server recipes still read a run's takes (old tries with 2–4 takes show as before; Swap again sends
  one); the connector's `run` keeps its own `tries` 1–4 (separate runs, as calling run again; only its wording, which
  pointed at the Studio's Tries, changed); N (GPT Image, and any model whose Atlas schema has a count) is untouched.

## Gates

tsc 0 · lint 0 errors (3 old warnings in StudioPlay) · wan 7/7 · studio:play 149/149 (repins: the fresh draft and the
read-back have no `tries`; an old kept Tries is dropped) · studio:keep 51/51 · enhance 23/23 · voice:her ok ·
price-lines 7/7 · character-swap 434/434 · describe 83/83 · character-swap-video 225/225 · clean-batch 58/59 (the same
one red on main: "workflows route: golden: stopped at createRun"). Not run: `next build` and the logged-in walk
(removals only; the deploy Action builds).
