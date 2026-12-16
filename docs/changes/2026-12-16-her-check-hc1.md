# HC1 · Generate asks first when a picture is of another character than the one selected (2026-12-16)

**Ask (the owner, 12-16 09:31Z):** "you have a good image of your model, let's say Elena … we put it in the carousel or
any other mode, but we still have Aria selected … then it uses the Aria picture for the reference, but the actual image
is Elena … When you click generate, in that case, it should warn us". It had just happened: nine Carousel runs
(12-16 09:22–09:25Z) had Aria selected and a Krea 2 picture made for Valentine as Her picture; from 09:28Z the same
picture went with Valentine.

**How a file knows its character** (`lib/studio/herCheck.ts`, pure), in this order:
1. one of the **selected** character's own pictures (Her photos' list — references, sheets, candid photos — and their
   cut-outs) → hers, never asked about (two characters can share a file: Elena's slots are Valentine's files);
2. its `her` mark (Her photos stamps one of a character's pictures, CSW7);
3. the database, read in the browser (`components/studio/play/useHerFacts.ts`, RLS, no route): the reference rows that
   store it (`character_assets.url` / `nobg_url`), then the generation that made it — SG1's rule
   (`saveGuard.originOfGuardRow`: Subject 1, `params.characterIds[0]`, `params.run.characterId`); a file tied to several
   characters is the selected one's when she is among them;
4. its folder (`characters/<account>/<character>/…`, `herSwitch.folderHerOf`).
A character not in the Studio's list (retired, deleted) counts as no one. Checked on the live data: the Photo of each of
the last 24 Carousel runs was found by its generation row, and its folder named the same character.

**Where it asks.** `StudioPlay` `generate()`: every engine's press is now one path — a press that can't go still says why
in the engine's own words; one that can asks first (`herCheckOk`), then brings Output back and presses the engine. The
plain model asks after its own "Not sent" checks, before the missing-tag question (MT1). What each press hands over
(`herCheckPics`): Carousel = its pictures (CB7: several at once, one question for all); Pose control / Describe & generate / Krea 2 / Qwen 2.1 = the pictures to work
on (Describe & generate + its References); Dubbing + Lip-sync and the video swap = the reels; Motion control and
Seedance creative = their Inputs list (sounds left out); a plain model = the pictures it sends. The tools (Keyframe,
Cut-out, Depth, Draw) make no try of hers: not asked. "Again" / "Use again" on a try re-runs what that try was sent:
not asked.

**The question** (the app's dialog via `ask()`, never a native one):

> **This picture is of Elena** · Aria is selected. Switch to Elena, or generate with Aria anyway?
> [Cancel] [Generate with Aria] **[Switch to Elena]**

Several files: "2 of 5 pictures are of Elena and Katzu" (Switch is offered only when every other file is the same one
character; else [Cancel] **[Generate with Aria]**). Reels say "video". **Switch to Elena** switches through the
character picker's own path (`followHer`: her references in the bar follow her, the toast says what moved) and sends
nothing — "Elena is selected · Nothing was sent. Check the bar, then press Generate." when the switch moved nothing.
**Generate with Aria** goes on and is remembered for the page's life for that set of files and that character, so the
same bar never asks twice. Nothing selected, no one's files (Trending, uploads, the Library), a read that fails or takes
longer than 2.5 s → no question, the press goes as before.

`followHer` now answers whether it showed its toast. Golden: `npm run her-check:golden` (20: the rule + the sources);
`character-swap:golden` repinned for the one engine path. No route, no table, no migration.
