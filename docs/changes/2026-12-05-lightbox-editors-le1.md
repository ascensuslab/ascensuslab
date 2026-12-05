# 2026-12-05 · LE1 · Edit in the lightbox (the CRM's photo editor; the video editor's entry)

**Ask (Adam, owner).** In the lightbox, a button opens the photo editor on a picture and the video editor on a video —
INSIDE the lightbox (an overlay, no navigation). The photo editor is exactly the agency CRM's. The video editor is ported
by a parallel slice; this one gives it its entry point.

**Decisions.**
- **The photo editor is vendored byte for byte**: `public/vendor/photo-editor.js` = the CRM's `/vendor/ct/photo-editor.js`
  (sha256 `cd71ee395700…`, the CRM's own pin, used as `?v=`), with its `apple-emoji.js` beside it (the editor loads it from
  its own folder; without it a 404). Loaded once, on the first Edit. `public/vendor/**` is in eslint's ignores (never edited,
  never linted). Its outside fetches are the CRM's: Google Fonts (Roboto Condensed), MediaPipe on jsDelivr + Google's
  model files (Body / Retouch tabs), the emoji images.
- **The button**: top strip, after Side by side (glyph + "Edit", the strip's `title` tips: "Edit this picture — the
  original stays as it is"); phone: a pencil before Details. Shown on a picture or a video whose file we can fetch: on our
  storage (its CORS answers the app's origins — checked: `storage.ascensuslab.com` → `Access-Control-Allow-Origin` for
  `http://localhost:3005` and `https://www.ascensuslab.com`, preflight 204), or a Trending item's (copied to our storage
  first by `POST /api/trending/copy`, free — the Download's way). Anything else (a file on a provider's host outside
  Trending) shows no Edit. Not on Compare's grid. The file edited = the one on show (the raw while Raw is on, a
  reference's no-background copy until Original).
- **Keys**: while an editor is open (or loading) the lightbox's key handler returns at once — esc, arrows, space, i, c, l,
  Tab are the editor's (the photo editor's esc = its own close, with its unsaved-changes ask). The stage's video pauses.
  Closing is back on the same item, the focus in the dialog.
- **Saving = a NEW output, never a replacement** (originals are sacred). The photo editor's menu: **Save as a new
  picture** · **Download**. `saveEditedMedia(blob, { name, kind, from, width?, height? })` (`src/lib/editedMedia.ts`):
  the app's one upload path (`uploadFile`, `library: false`; JPEG / PNG / MP4 only; a video's poster as for any video) →
  `POST /api/edits` → one completed `generations` row (endpoint / mode "edit", model "photo-editor" | "video-editor",
  prompt "Edited · <name>", `params.edit { kind, name, from }`, the source output's character carried) → when the original
  sits in a Saved folder (the Saved tab's `inOf`), the edit is saved in the same folder (`saveOutputsToFolder`).
  **Why a generations row**: a Saved entry is a pointer to a Trending item or to a generations row — nothing else can be
  filed; the Library takes no videos. As an output, the edit is at the top of All generations, can be saved / moved /
  trashed like any output, and shows on her character page. Costs reads it as a $0 row. Not in a Saved folder → All
  generations only (Open goes there).
- **After a save**: the editor closes quietly and the lightbox shows one line over the stage's foot, "Saved as a new
  picture [in <folder>] · Open" (12 s; a failure in the same place). No native dialog anywhere.
- **The video editor's contract** (`src/components/videoEditor/VideoEditorOverlay.tsx`, a STUB here — "Video editor —
  coming" + Close): `default function VideoEditorOverlay(props: { src: string; name: string; poster?: string; onClose: () =>
  void; onSaved?: (saved: SavedEdit) => void }): JSX.Element`, loaded with `next/dynamic` (ssr: false); `src` is fetchable
  from the app's origin; it saves through `saveEditedMedia(…, { kind: "video" })` and calls `onSaved`.

**Files.** `public/vendor/photo-editor.js` + `apple-emoji.js` (new, vendored) · `src/components/lightbox/LightboxEditors.tsx`
(new) · `src/components/videoEditor/VideoEditorOverlay.tsx` (new, stub) · `src/lib/editedMedia.ts` + `editedMediaModel.ts`
(new) · `src/app/api/edits/route.ts` (new) · `Lightbox.tsx`, `PhoneLightbox.tsx`, `lightbox.css` · `src/lib/activityWords.ts`
("POST /api/edits") · `eslint.config.mjs` (ignore `public/vendor/**`) · `docs/CODE_MAP.md`.

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (48 warnings) · `slots:lightbox-golden` 51/51 · `saved:golden`
224/224 · `feed:ui-golden` 321/321 (repins (m) and (t): the strip's tips gain Edit) · `media:ui-golden` 81/83 (repins (g);
the two inventory failures are the same on HEAD) · `team:golden` the X route-words check now names `/api/edits` (its other
wordless routes, E and M fail on HEAD too) · `trending:copy-golden` 94/97 as on HEAD · `characters:ui-golden` fails to
load on HEAD too (a CSS import). Not run: `npm run build`, the logged-in walk, a real save (no dev server in this slice).

**Migration?** No (the row uses existing columns).

## LE2 · the retouch mode in the lightbox (the frame + the picture)

**Ask (Adam, on LE1).** "It must not open a new page … it must really fit the lightbox — the same design — and only open
the features essential to editing, mainly retouches to modify the body … For anything more we'll use the full Photo / Video
Editor in the agency CRM … something very light for very quick changes, not a complete editor. Redo the design."

**Decisions.**
- **No overlay any more: Edit switches the open lightbox into a retouch mode, same item, same frame.** The stage keeps the
  media's own box (same place, same size; `.lb-media.lb-rt-media`) and shows the kind's stage; the Details panel (same 260 px,
  same chrome and type) is titled **Retouch** and holds the kind's panel, with one note ("The original stays as it is.
  Cropping, colour and text are in the agency CRM's editor."); the top strip keeps the id and meta, then the error (red) and
  **Undo · Redo · Before (hold; `\` on the stage) | Download · Cancel (quiet, the ring) · Save as new (black, 28)** in the
  strip's own button styles; a busy line (an amber working dot + "Preparing the file" / "Uploading 42 %") replaces all but
  Cancel. Undo / Redo / Before stay in place, disabled when the session has nothing (no jumping strip). Hidden while
  retouching: the neighbours strip, the arrows, the making rail and sheet, Raw / Side by side / the page's actions, Details,
  Close, the "Saved" line. A click beside the picture does nothing (Cancel does).
- **Keys** (Lightbox.tsx hands them to `useLightboxRetouch.onKey` after its Tab trap and the over-the-lightbox check — the
  in-app confirm owns its keys): esc = Cancel; ⌘Z / ⇧⌘Z (⌘Y) = undo / redo, from a focused slider too; ← → i c l g and a
  stray Enter do nothing; a slider's arrows stay the slider's; Space (pan on a brush tab) and `\` (before) are the kind's.
  Cancel with changes asks with `confirm()` (Dialog.tsx, "Discard the retouch?" · Discard changes / Keep editing); never a
  native dialog.
- **Save as new** → `session.save()` (a NEW output through `saveEditedMedia`, the original's Saved folder when it sits in
  one) → back to the normal view with LE1's "Saved as a new picture · Open" line. A failure stays in retouch, the message in
  the strip.
- **The phone** (< 700 px): PhoneLightbox draws the retouch screen (`PhoneRetouch`) in place of its own, in its style: the top
  bar Cancel · Undo · Redo · Before · Download · Save (44 targets, Save black 34), the stage on top, the Retouch sheet under it
  in the flow (radius 8 8 0 0, `--m-panel`, the grab, 44 dvh; tabs 32 with 44 hit areas, chips 34).
- **Unchanged from LE1**: which items get Edit (`editTargetOf`), the Trending copy before a file off our storage (the strip
  says "Preparing" meanwhile), the save path (`src/lib/editedMedia.ts` → `/api/edits`, untouched), the Edit button itself.
- **The picture: `usePhotoRetouch` on the CRM editor's ENGINE, its Retouch · Body · Reshape tools only** (no Crop, Adjust,
  Filters, Text — those stay in the CRM). Results are the CRM's: same renderer (WebGL2), recipe, MediaPipe models, export
  (full resolution; JPEG with the source's EXIF, PNG stays PNG).
- **The Lab's copy of the module is PATCHED (no longer byte for byte)**: `public/vendor/photo-editor.js`, from the CRM's
  `/vendor/ct/photo-editor.js` sha256 `cd71ee3957006428d37661531e906639d23067008419f180e3ad596276bbcaa4` → the Lab's
  `9416c543852d7124dcf178676e68fc583ca0bd48485b22c5beaeb670499d3838` (`?v=9416c543852d`). The patch is one backward-compatible
  embed option: `AscPhotoEditor.mount({ stage, panel, tools, pad, preview, prepare, name, lang, onChange })` →
  `{ undo, redo, reset, compare(on), export(), saved(), destroy() }`. It runs the SAME `open()` closure with a second
  argument: the editor's root goes into the host's stage box (its title bar hidden), its side (tabs + panels) moves into the
  host's panel box, lookups search both, only the listed tabs are drawn (the first one on), tips work on both, the host hears
  `{ ready, dirty, canUndo, canRedo, comparing, error }`, the module's keys shrink to `\` and Space + drag (the host owns esc
  and ⌘Z), no Roboto Condensed load, no emoji in the embedded panels' headings, nothing done to `<html>`'s overflow; two CSS
  lines place the embedded root. `open()` behaves as before for the CRM path, except that the Apple-emoji script now loads
  when `open()` is first called instead of when the module loads. Restyled in the Lab's tokens by scoped CSS
  (`lightbox.css` `.lb-rt-*`: the `--ape-*` palette mapped to `--m-*`, the tabs a segmented track, chips as filter chips,
  presets as cards with the ink ring, group labels as Details', the stage's pills as glass, its tips as the solid popup).
- **Removed**: the modal photo-editor flow (`EditorHost`, the module's `open()` from the Lab), the mount of
  `VideoEditorOverlay` (the video agent deletes its files), `public/vendor/apple-emoji.js` (only the Text tab used it; the
  Lab never calls `open()`; the video editor has its own copy under `public/video-editor/vendor/`).

**Files.** `src/components/lightbox/LightboxEditors.tsx` (reworked) · `src/components/lightbox/retouch/usePhotoRetouch.tsx`
+ `retouchModel.ts` (new) · `Lightbox.tsx`, `PhoneLightbox.tsx`, `lightbox.css` · `public/vendor/photo-editor.js` (patched) ·
`public/vendor/apple-emoji.js` (removed) · `docs/CODE_MAP.md`.

**Gates.** `npx tsc --noEmit`: 0 outside `src/components/videoEditor/` (the video agent's work in progress) · `npx eslint
src/components/lightbox/` 0 · `slots:lightbox-golden` 51/51 · `saved:golden` 224/224 · `feed:ui-golden` 321/321 ·
`media:ui-golden` 81/83 (the two inventory failures as on HEAD) — the three Lightbox goldens run with a `.css` import stub,
because `useVideoRetouch.tsx` (video agent) imports `./retouch.css`, which plain `tsx` cannot load. No repin. Not run: the
browser walk (no browser in this slice), `next build`, a real save.

## LE2 · video (the quick video retouch)

**What.** `useVideoRetouch` (`src/components/videoEditor/useVideoRetouch.tsx`) fills the frame's contract
(`lightbox/retouch/types.ts`) for a video, on the agency CRM's video ENGINE (`src/lib/videoEditor/v2`: Player, History,
the WebGL2 fx pipeline, MediaPipe body / face analysis, the CapCut export), with its Retouch panel cut to **Body · Face ·
Skin** (their sliders and preset chips; Color, Film, Detail, Stabilize, Presets, the timeline, text, audio and every other
editor tool stay in the CRM). The file is fetched once (`?cors=` reload, progress in `busy`: "Loading N %"), probed with
mediabunny (size, fps snapped to the common rates, audio), and made a one-clip project. **Stage** (`stage.tsx`): the
retouched frame drawn live by the Player on a canvas contained in the media box (poster until the first frame, pixels capped
at the source width and dpr 2), the lightbox's own `.lb-ctl` controls (play / pause, the time, the app's one volume, a bar to
click or drag), looping; Space plays, `\` held (or the strip's Before) shows the untouched video with an "Original" tag.
**Panel** (`retouch/panel.tsx`, `retouch.css`, plain `vr-` classes in the kit's tokens, light and dark, phone sizes at 44):
a segmented Body · Face · Skin track (a dot = the tab changes something), the analysis line (downloading the models,
"Analysing body N %", Cancel / Retry), the tab, "Reset <tab>". Every change is one History step (a slider drag = one);
Undo / Redo / Reset / `dirty` come from it. **Save / Download**: `exportFx` (the full-quality analysis pass) then
`exportProject` — HEVC, else H.264, the CapCut MOV mux and file name (`lv_0_….mp4`), at the **source's own size and fps**
(new additive `size` / `exactFps` export options; bitrate = the CRM's 1080p CapCut rate scaled by area, ×1.5 above 30 fps),
audio kept; "Rendering N %" in `busy`; one render serves both buttons while the project doesn't change. Save hands the blob
to `saveEditedMedia(blob, { kind: "video", name, from })` ("Saving N %"); Download saves it in the browser. Nothing
persists (no autosave, no cloud). Closing frees everything: the Player, the fx session, the engine and its Worker / GPU
(`fxReleaseEngine`, new), the segmenter (`releaseSegmenter`, new), the object URL; `opts` null costs nothing.

**Engine edits (additive).** `export.ts`: `size` / `exactFps`, `hasTextItems` (fonts and Apple emoji load only for a project
with text) · `player.ts`: fonts asked only when a text or caption item appears · `fx-bridge.ts` `fxReleaseEngine` ·
`segmentation.ts` `releaseSegmenter`.

**Removed.** The ported full editor UI: 43 files (≈ 8 600 lines) under `src/components/videoEditor/` (the overlay, editor
screen, timeline, toolbar, panels, export modal, camera, cloud, `ui/`, `editor.css`, the Color / Film / Detail / Stabilize /
Presets / LUT tabs) + `src/lib/videoEditor/editor-cloud.ts` (unreferenced, untested) · `public/video-editor/` (IG fonts +
`apple-emoji.js`, 6 files: loaded only for text) · deps `lucide-react`, `clsx`, `tailwind-merge`,
`class-variance-authority` (lock updated). `globals.css` keeps its two `@source not` lines (new comment: neither folder is a
source of utilities). The engine and its tests stay.

**Gates.** `npx tsc --noEmit` 0 · `npx eslint src/components/videoEditor src/lib/videoEditor` 0 errors (4 old warnings in
engine tests / `normalize.ts`) · `npm run video-editor:test` 664/664 (`labels.test` threshold 45 → 15: the panel now has 21
strings). Not run: a browser walk (no browser in this slice), a real export / save, `next build`.

## LE3 · polish
- **Strip** (`lightbox.css` LE3, retouch only): the top strip is a size container and never leaves its column — keys hint hidden ≤ 900 px, the meta then the id truncate, Before goes icon-only with its tooltip ≤ 680, the meta hidden ≤ 560; Cancel and Save as new always shown; the normal strip untouched.
- **Video panel = the photo's** (`retouch/retouch-ui.tsx` `PresetCards` · `ZonePicker`, `tab-body/face/skin.tsx`, `panel.tsx`, `retouch.css`): preset cards (name + one line, the ink ring; skin cards with the photo's swatches), zone chips (" •" on a changed zone) + ONE slider for the chosen zone with its end phrases (Skin: the fine-tune chips), "Reset <tab>" as the photo's; the photo's sizes, paddings, track and knob, the tab scrolling under the track, phone sizes; same fx paths, one undo step per drag, the analysis line on top; the zone kept per tab while open.
- **Tips stay inside the viewport**: the photo module's tips now wrap inside their 280 px (CSS); the video's `Hint` is measured before paint — under, else above, clamped 8 px inside the viewport — in the photo tip's style. Gates: tsc 0 · eslint 0 · video-editor:test 664/664 · slots:lightbox-golden 51/51 · feed:ui-golden 321/321 · saved:golden 224/224.

## LE4 · generated only
Adam (12-05): "les edits doivent concerner uniquement le contenu qui a été généré … uniquement le contenu que nous créons
sur Ascensus Lab." Edit now appears (desktop and phone; otherwise no button at all) only on an item the page marks
`LbItem.generated` whose file is on our storage, never in the Trending variant and never on a reference
(`LightboxEditors.tsx` `editKindOf`; default = not editable). The mark is set where items are built from a Lab run's
output: every `generations` row (all its inserts are Lab runs — wan / swap / RunPod / model runs / carousel / upscale /
`/api/edits`; Trending copies live in `trending_copies`, Saved posts are `saved_items.item_id` pointers) through the Feed's
`lightboxItemOf` (Feed, Saved's outputs, Characters' Made with, Originals' outputs) and History's `lbItemsOf`; the Studio's
tries (`outputLightbox.ts`: a plain try, a swap's made steps — Depth map, Room only, Swap / Generate, Cut-out, the Video —,
the carousel's slides, its 4K grid and cut (`CarouselTry`), a Cut-out / Depth tool try), the Templates page's tries and the
old Video Studio's run video. Not marked: Trending posts and their copies, references and character templates, the pictures
a try was sent, the picture to reproduce, a Keyframe / frame, a Draw tool drawing, the run page's step files. The Trending
copy path (`/api/trending/copy` from the retouch, `EditTarget.trending`) is gone. Goldens: media:ui-golden + feed:ui-golden
fixtures carry `generated` (as the Feed's builder sets it) + new checks (no Edit when unmarked / a reference / Trending;
`lightboxItemOf` marks it).

## LE5 · edits in Saved, $0, length

Seen on production after the first two saves (a photo edit, a video edit). (1) The photo edit was missing from Saved ›
Outputs ("Outputs · 15" under "16 outputs") and from All generations: both build their tiles with the Feed's model, whose
set (`jobsView galleryOf`) kept videos, swap pictures and model runs only — an edit's picture is none of them (the video
edit passed by its `.mp4`). `editedMediaModel isEditRow` (mode "edit", or `params.edit.kind`) now joins the set; the Feed's
kind backfill (`FEED_BACKFILL`) asks for edits of that kind too (cache:golden repinned). (2) "Cost ≈ $0.13 · your key" on
the video edit: `useSpend rowUsd` priced an unknown row as a default RunPod run (300 s for a video). `rowUsd` reads an edit
as $0 (the Details show no Cost line, History / the Feed's spent follow), `summarizeSpend` skips it, Search's `barMoney`
too. (3) "Length —": the video save now sends the export's `duration` (`ExportResult.duration`) → `params.edit.duration`;
`lengthOf` reads it (Saved's length sort too). Rows saved before LE5 keep "—" (no write to existing rows). Goldens:
saved:golden (the two edits are tiles; a video edit's seconds), feed:ui-golden (in the set; no Cost; Length "0:12").
