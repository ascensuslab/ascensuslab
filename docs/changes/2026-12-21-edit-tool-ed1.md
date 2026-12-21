# ED1 · Edit as a Studio tool (2026-12-21)

**Ask (Bartolic, 12-21):** "the editor … should be its own thing inside Studio, in tools or something — it's very useful."
He confirmed the reading: **Edit** joins Keyframe · Cut-out · Depth map · Prompt · Draw in the Engine menu's Tools; a picture
or a video put in the bar opens the same editor that is live in the Lightbox (Edit v2, PRs 529 / 530), without the Lightbox.
Not built, asked: the standalone **Mesh** tool (project memory `editor-standalone-1219`).

## What it is
- **One editor, not a copy.** The Lightbox's engines (`usePhotoRetouch` for a picture: Body · Mesh · Skin · Steps;
  `useVideoRetouch` for a video: Body · Face · Skin · Steps) run through one shared host,
  `lightbox/retouch/useRetouchHost.tsx` (the part of `useLightboxRetouch` that was never the Lightbox's: the dynamic
  `RetouchSessionHost` + the session it hands up). `useLightboxRetouch` now uses it too — same behaviour, one place.
- **Two columns, as the Studio is:** the editor's *panel* (tabs, sliders) in the bar under the file's card (Remove ×); the
  editor's *stage* on the Output side, as big as it is, with Undo · Redo · Before (hold) · Download in its header. The foot's one
  button is **Save as new · Free** — the Lightbox's own save (`saveEditedMedia`): the file uploaded, a NEW output of the
  account (All generations), the original never touched. ⌘Z / ⇧⌘Z work while the stage is up.
- **Its place** takes a picture or a video as it is (a carousel gives its slide): a drop, + on a tile, a try dragged in, an
  upload. It must be on our storage (the editor reads it through the app's origin; Trending items are copied over first, as
  for every tool). A changed edit asks before a new file replaces it (Discard / Keep editing).
- **Tries:** a saved edit is a try kept in the browser like Draw's (`edit:<uuid>`, `lib/studio/edit.ts`), numbered with the
  rest, in the session strip; its Output card: Save (to a folder — it is a real output row) · Download · Original, From, Next
  (a picture: Use in Character swap · Use as a picture · Cut-out · Depth map · Make a video · Edit it again; a video: Edit it
  again), Use again = the file it was edited from. After a save the file leaves the bar and the try shows; a try picked over
  the stage hides it ("Show the editor" in the bar brings it back).
- URL: `/studio?tool=edit` works like the other tools.

## Decisions to know
- **Adam's LE4 rule** ("edits only on content we generated") still governs the Lightbox's Edit *button* (`editKindOf`). The
  Studio tool takes any picture or video on our storage, as Bartolic asked ("a picture or video dropped in").
- The editor's sliders are not kept across a reload (the file is) — the same as the Lightbox.
- Switching the engine away from Edit mid-edit drops the unsaved edit (the file stays in the bar); only a *new file* asks first.

## Files
New: `src/lib/studio/edit.ts`, `src/components/studio/play/edit/{useEdit.tsx,EditBlock.tsx,EditStage.tsx,edit.css}`,
`src/components/lightbox/retouch/useRetouchHost.tsx`, `scripts/edit-tool-golden.mts` (`npm run edit-tool:golden`, 16 checks).
Touched: `lib/studio/tools.ts` (the sixth key), `lib/editedMediaModel.ts` (`generationRowOfUrl`, `editFileNameOf`),
`LightboxEditors.tsx` (uses the shared host + helpers; `BeforeButton` exported), `tools/{useTools,ToolBar,ToolTry}`,
`engineCustom.tsx` (the menu row), `toolIcons.tsx`, `StudioPlay.tsx` (stage branch, tries, Lightbox items), `studio/page.tsx` (css).

## Gates (cloud)
`tsc --noEmit` 0 · eslint on the touched files 0 errors (3 old warnings in StudioPlay) · `npm run build` clean · `edit-tool:golden`
16/16 · `draw:golden` 27/28 (the one fail, "?tool=draw picks Draw in the unified Studio", fails on main too). Looked at in a
throw-away dev harness (the real `useEdit` / `EditBlock` / `EditStage` in the Studio's two columns, a real picture and a real
reel, headless Chromium, 1440 and 390): the photo and the video editor come up, a body slider drags, Undo / Redo / ⌘Z /
Before work, 0 console errors (MediaPipe's own INFO line aside). **Not done:** a logged-in walk of the real Studio and a real
Save (no account or storage keys in this container) — the Save path is the Lightbox's, untouched.
