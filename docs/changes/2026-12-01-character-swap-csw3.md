# 2026-12-01 — CSW3 · The four tools as engines, a plain model's bar, the Template menus (slice 3)

**Ask.** The Character swap handoff, README 5–7 and screens 06–08: Keyframe, Cut-out, Depth map and Prompt (Neon) become
pickable Engine picks (no "Soon"); picking one keeps the page, the bar asks for what the tool needs and the foot holds only
the tool's one black button; a tool's output is a try in Your tries, numbered with the rest, and its Next row sends it on in
one press. A plain model's bar gets this morning's composer (the pictures grid, the prompt with tag chips, the Template menu
as wide as the bar, the settings as open rows). Character swap's try gets the Template menu on Neon's paragraph and on the
prompt.

**Decisions.**
- **Tools are engine ids** `tool:keyframe|cutout|depth|neon` in the draft (`lib/studio/tools.ts`, pure). They are pickable
  in the Image Studio only; in the Video Studio they stay listed with "In the Image Studio". The Engine menu keeps today's
  look (the tool's mark on the trigger).
- **Runs.** Cut-out, Depth map and Neon reuse `8fbb355`'s helper run path (`play/calls.ts` `startCall`, one-step workflow
  runs) stamped `params.studio = { page: "helper", tool, model, input }` (Neon: `tool: "prompt"`, `helper: HelperStamp`).
  This morning those were kept out of the feed; `useStudioRuns` now reads `page` null **or** `helper`, so they are tries,
  numbered with the rest. **Keyframe has no run**: a take is `POST /api/blueprints/frame` (free), and its tries are kept in
  the browser (`studio-tools:frames:v1:<studio>`, the last 40), merged into Your tries by time.
- **Each tool's bar**: Keyframe = the reel big at 9:16 with Remove, "This frame" to a hundredth, "of" the length,
  "Frame n of total", frame back · play · frame on (← → space), the filmstrip with a playhead (drag to scrub).
  Cut-out = the picture + "Cut out with" Bria RMBG 2.0 · Midjourney V8.2. Depth map = the picture. Prompt (Neon) = the
  pictures grid ("Drop pictures or a reel here, or add"), in the foot the Template menu over the template text (her look a
  chip, "+ your note"), "Writes with" + the model (a model that can't read what is put in is greyed).
- **A tool's try** (`tools/ToolTry.tsx`): Cut-out on the checkerboard; Neon's answer with a word count and Copy; the side
  column Made with · From (· Sent with it · Template for Neon); Use again puts its input back in the tool.
- **Next targets** (`tools/useTools.ts`): Use in Character swap → Engine = Character swap, the picture in its place; Use
  as a picture → the plain model used last (`studio-play:last-plain:v1`, else Seedream 5.5 Edit), the picture added (a
  depth map goes first); Use as the prompt → that model, the words in the template's place — the `{{neon}}` token, else
  the words put there last time, else the whole prompt — marked (`<mark>`), ⌘Z puts the old text back; Depth map /
  Cut-out → that tool with the picture in. A plain model's try gains Cut-out between Use as a picture and Make a video.
- **A plain model's bar** (`composer/`): `PicsPanel` (4 across at 3:4, the tag top left, Remove top right, the use box
  bottom right, drag to reorder; unticked = dimmed, no number; the model's limits refuse with a reason) and its last row,
  the dashed "Drop pictures here, or add" with "4 of 10" and Clear; the foot = the pull handle, the Template menu as wide
  as the bar, `TagPrompt` (chips for @img1 / @vid1; Neon's words marked; grows to about half the bar, then scrolls), the
  model's settings as open rows (Shape one segmented row, its Size under it), Tries, Generate. **Tags** are @img1 / @vid1
  (`lib/studio/tags.ts`) and are turned into the model's own words at send time (`toModelPrompt`); old "@Image1" prompts
  are sent as before. The bar's Add tabs are gone; the dashed place shows the right side's last source (CSW2).
- **With CSW2** (cherry-picked onto this branch, `3ae969d`): each tool's place is a bar place (`useBarPlace`, CSW2's
  rules): Keyframe `reelAccepts` (a picture is refused: "Keyframe takes a frame out of a reel"), Cut-out and Depth map
  `pictureAccepts` (a reel or carousel lands as its tile's picture), Neon `modelAccepts` (pictures and reels); the plain
  model's place is off while a tool is in the bar; `PicsPanel` and the tools' places draw CSW2's "Drop it here" (their own
  file drops are gone: files land through the bar). A finished tool try drags into the bar as its picture (a frame, a
  cut-out, a depth map; Neon's words do not). A tool's press brings Output back, as Generate does.
- **Pick another frame**: a "Frame …" picture keeps its reel (`tools/frameSource.ts`, in the browser: a reel's cover
  frame landed by CSW2's `land.ts`, or a Keyframe take); on Character swap's place its tag is a button that opens Keyframe
  on that reel at that time. A carousel's "Slide …" tag stays a label (Keyframe takes reels).
- **Character swap's try**: a Template menu under Neon's paragraph (the helper templates, `/api/studio/helper-templates`:
  a pick is what Write again asks, her look filled in; "Write again asks · <name>") and under the prompt (the Studio's
  prompt templates: a pick is the prompt's draft for Swap again).
- **Not built**: "Open in Cut-out" offering "Put it in Try n" first — no image try step has Open in Cut-out yet (it belongs
  to the video swap's try); TODO when that step exists.

**Files.** `lib/studio/tools.ts` (new, pure); from `8fbb355` unchanged: `lib/studio/{helper,helperTools,helperTemplates,tags}.ts`,
`app/api/studio/helper-templates/route.ts`, `components/ui/useFilmstrip.ts`; `components/studio/play/tools/` (new:
`useTools.ts`, `useToolViews.ts`, `toolInputs.ts`, `ToolBar.tsx`, `ToolTry.tsx`, `TemplateMenu.tsx`, `tools.css`; from
`8fbb355` create/helper: `useHelper.ts`, `LlmMenu.tsx`, `TemplatesDialog.tsx`, `TemplateText.tsx`, `store.ts`);
`components/studio/play/composer/` (new: `PicsPanel.tsx`, `composer.css`; from `8fbb355`: `ChipText.tsx` (+ `marked`,
`onUndo`), `TagPrompt.tsx`); `StudioPlay.tsx`, `EnginePicker.tsx`, `engineCustom.tsx`, `useStudioRuns.ts`,
`swap/SwapTry.tsx`, `swap/SwapBar.tsx` (the tag button), `source/land.ts` (the frame keeps its reel),
`tools/frameSource.ts`; `studio/images/page.tsx`, `studio/videos/page.tsx` (the two stylesheets).

**Gates.** tsc 0 · lint 0 errors (46 old warnings) · wan golden 7/7 · character-swap 80/80 (repinned: the plain prompt is
`TagPrompt` — no hint line — with the same placeholder) · studio-play 91/91 · studio-source 38/38 (CSW2's) · blueprints 34/34 · edit 25/25 · size 37/37 ·
price 9/9 · setting-help 29/29 · history-ui 98/98 · swap-prompt 5/5 · models-page 294/308 and studio-ui / swap (missing
`design/` and Mac files) as before · `npm run build` clean. Walk: the dev server against a fake Supabase (a cut-out, a
Seedream try, a Neon answer, a depth map; a Keyframe try in the browser), 1440 light + dark and 390, 0 console errors,
no paid button pressed (with CSW2: the switch in the title row; Pick another frame from Character swap's tag) —
`/mnt/project-files/character-swap-build/slice3/`.

**Migration?** None.
