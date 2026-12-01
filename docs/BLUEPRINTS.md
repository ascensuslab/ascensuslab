# Blueprints (test page) — history

> **Replaced on 2026-12-01 by Blueprint mode** (Create · Studio's third tab, `/studio/blueprint`;
> `docs/changes/2026-12-01-blueprint-mode.md`). `/blueprints` now leads there. This page records the old test page;
> its code is in git history before that commit.

`/blueprints` (Create › Blueprints). One reel at a time through a blueprint's steps. Built 2026-11-24 to test the idea
on one real Anna reel before the Studio is replaced; the Studio and its "send to Studio" stay untouched until then.

## What a blueprint is
Plain data in `src/lib/blueprints/` — one file per blueprint (`annaWalking.ts`), listed in `index.ts` `BLUEPRINTS`.
Each step names: the default model, the pictures that go in (in order: image 1, image 2, …), the prompt, the model's
other settings (`size`, `resolution`, `duration: "reel"` = the reel's length, …), and whether it is optional or takes
an outfit. Nothing in a blueprint runs anything; the page pre-fills a step from it and everything stays editable.
A picture reference is one of: `frame`, `reel`, `outfit`, `latest` (the result chosen in the nearest earlier step),
`step:<key>`, `slot:<n>` (her reference slot, `lib/characterSlots.ts`), `template:<key>` (face-front, faces, bodies), `label:<name>` (her extra picture with that label, case and spaces ignored), `a|b` (the first of these she has),
`url:<address>` (added by hand). `lib/blueprints/model.ts` resolves them and builds the model's inputs.

## The page
- Tabs: Reel, then the blueprint's steps; the next button top right (Next / Skip for an optional step / New reel).
- Reel: pick her, a Saved folder and a reel (copied to our storage by `/api/studio/clip`), scrub, "Use this frame"
  (`POST /api/blueprints/frame` → a full-size PNG under `uploads/<user>/`). Every frame taken stays; one is in use.
- A step: model (the blueprint's or a daily model, `DAILY_MODELS`), pictures (numbered in the order they go in; tick,
  untick, add: her pictures, frames and results of this reel, an upload), outfit (her Library outfits, clean folders
  first), prompt, settings, one Generate with the price. Every Generate is a try; each try has "Use this".
- A Generate = a one-step run on the Playground's path (`runDefinition` + `modelDefinition`, the `one` recipe on the
  worker), with her as the character and the note "Blueprint · <name> · <step>": results land in History and the Feed.
  A reel over 15 s goes into a video step as its first 15 s (`/api/video/trim`, once per reel).
- The run (picks, tries' ids, the choice per step) lives in the browser (`localStorage` `bp-run:<blueprint>`). Batch
  later = many runs of one blueprint; the state shape (`RunState`) is what a table would hold.

## Not in it yet
Neon's keyframe pick and scene notes (the frame is picked by hand; scene changes are typed as "- " lines), automatic
checks or retries (Claude keeps doing those), batch, saving an edited step back into the blueprint from the page.
