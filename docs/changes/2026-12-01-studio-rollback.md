# 2026-12-01 — SR · the one-Studio redesign rolled back (the previous Image Studio and Video Studio are live again)

**Why.** Bartolic, after using the live redesign (PRs #81, #82, #84): "the new design is shit. The previous design was
better, but the problem with the previous design is we don't have the control … For now, just bring back everything. So
pull it back to the previous design … I really like the helper thing, so the code from that is still useful; we're just
gonna redesign it to look like before." The next step is a new designer brief: the previous design, with the tools (Neon,
Keyframe, Cut-out, Depth) placed cleanly where the favourite models are, and a custom model / pipeline "Character swap"
(depth map + cut-out + Seedream swap + Neon) as the everyday way. No redesign in this change.

**What is live after it.** The code is exactly `71cccca` (the last commit before #81) plus the work since that does not
depend on the redesign:
- the previous **Image Studio** (`/studio/images`) and **Video Studio** (`/studio/videos`) — `components/studio/play/`
  (`StudioPlay` …), its own feed, its Add sheet;
- the previous **Create menu** in two parts: Image (Image Studio · Edit · Carousel) and Video (Video Studio · Blueprints ·
  **Tutorials**); the **Blueprints** test page at `/blueprints` again (Trending's and Saved's "Open in Blueprints" go there);
- **Trending's carousels shown whole** (TC1, #83) — kept;
- **Tutorials** (TU1, #80) — kept, in Create › Video; its "By hand" lines now name the previous design's places (the
  Playground's Gemini 4 Neon, Depth Anything V2 and Bria RMBG 2.0 pages; Image Studio › Add › Trending › Use this frame;
  Image Studio / Video Studio) instead of the helper box.
- Data written by the redesign stays and is harmless: helper templates (`workflow_presets` "studio:helper"), helper
  calls and tool runs (`workflow_runs` stamped `params.studio.page` "helper"), Blueprint-mode batches (`params.source`
  "batch"). Nothing reads them now. Katzu's Expressions picture (saved through the connector) is a normal character picture.

**Kept aside (recoverable).**
- The whole redesign is `8fbb355` on `main` (= #81 `3033307` + #82 `2a99037` + #84 `8fbb355`): the one Studio
  (`components/studio/create/**`), the helper box and its tools (`create/helper/**`, `lib/studio/helper*.ts`,
  `/api/studio/helper-templates`), Blueprint mode (`components/studio/blueprint/**`, `lib/blueprintMode/**`,
  `/api/blueprints/batches*`), and their goldens. `git checkout 8fbb355 -- <path>` brings any of it back; the reasoning
  is in `docs/changes/2026-12-01-{create-studio,helper-box,helper-tools,blueprint-mode}.md` (kept).
- The unmerged Trending switch in the Studio feed (Your results | Trending, drag from Trending into the composer, Select
  → Add to the composer): `/mnt/project-files/studio-rollback/trending-in-studio.patch` (on top of `8fbb355`). Its
  drag format and bring-over (`lib/mediaDrop.ts` TRENDING_DRAG_TYPE, `lib/trending/bringOver.ts`) fit any picture area.

**Gates.** tsc 0 · lint 0 errors · wan golden 7/7 · shell-ui and models-page goldens repinned (the old menu + Tutorials) ·
studio-play, blueprints, feed-ui goldens back to their pre-#81 form · `npm run build` clean · walk of the old Image and
Video Studio, the Create menu and Tutorials at 1440 light and dark and 390.
