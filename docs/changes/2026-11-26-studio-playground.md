# 2026-11-26 · ST1 · The Studio is a Playground with her and Trending at hand

**Why.** Bartolic, 2026-11-26: "lets redesign studio to basically be playground but with easily selectable stuff from
trending and our models", then "we can have open in blueprints/open in studio depending on how a reel got generated".
The mockup was approved ("ok its good").

**What.** `/studio` is now one generator page (`components/studio/play/StudioPlay.tsx`, logic in `lib/studio/play.ts`):
- **Model** at the top: the daily picture models, then the daily video models, then every model that takes pictures
  (`blueprints/ModelMenu.tsx`, new kind `"any"`). Wan 3.0 Prime / Normal switch when a Wan 3.0 model is picked.
- **Character** chips; her reference pictures are one tap to add.
- **From Trending**: the newest reels for her agency name (fallback: the newest reels). A tap opens the reel: pick a
  frame ("Use this frame", it goes in first) or, on a video model, "Use the whole reel" (cut to its first 15 s).
- **Pictures** in the order they are sent, numbered, reorder with ‹ ›; **Add** opens a sheet (`PickSheet.tsx`) with
  Trending, Saved, Characters, Library (outfits, backgrounds, props; "Only hers"), My results and Upload.
- **One prompt box, sent exactly as typed** (Blueprints' `PromptBox`, `@` lists the pictures). No templating.
- The model's settings, Tries 1 / 2 / 4, Generate with the price (estimate × tries).
- **Output** for the selected try with "Use as a picture" and "Make a video with Wan 3.0 Prime"; every try in a strip.

**How a Generate runs.** The Playground's one-step run (`runDefinition`, `/api/workflows/run-definition`) with the note
`Studio · <model name>` and `params.studio` = the page as it was (model, prompt, pictures, settings, her). `params.source`
is `"studio"` (handlers.ts validates `body.studio`, never together with `blueprint`). The draft lives in localStorage.

**Open in Studio.** `studio/fromRow.ts` `madeInTargetOf` = Blueprints' target (BP9) or, for a `Studio · ` note, the new
`/studio?open=<run>`, which restores the stamp (or the run's inputs for a run sent before stamps). History, the run page
and the Lightbox use it, so a result opens where it was made.

**Not changed.** The old mode pages `/studio/[wan|seedance|image|carousel]` still exist (not linked from /studio any
more); removing them is the Nov 24 decision, left for its own slice. No migration. No paid generation was run.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · `studio:play-golden` 13/13 (new) · blueprints, history-ui, feed-ui,
trending-ui, saved, workflows, shell, runs-ui green · build clean. Walk (stubbed API) at 1440 and 390: 0 console errors,
no horizontal overflow. Known red on main before this: models-page-golden 318/319 (BP1), studio:ui-golden (needs `design/`).
