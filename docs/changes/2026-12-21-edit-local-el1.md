# EL1 · The local editor: the app's Edit, in a zip Claude can run (2026-12-21)

**Ask (Bartolic, 12-21):** a local version of the editor that is "easily packagable" (he can share it with his team) and
"something you can also control" — so Claude on his Mac can apply settings to a picture, look at the result and adjust,
instead of going through the app. Origin: fixing Elena's heads; the 12-19 standalone page (Gemini's Mesh + the old
photo-editor.js) predates Edit v2.

## What it is
`scripts/ops/edit-local/` (no deploy: `scripts/ops/**` is in the Action's `paths-ignore`) builds `dist/ascensus-editor.zip`
(≈ 3 MB) **from the app's own source**, so it cannot drift: `npm run edit-local:pack`.

- **The engine = Edit v2's picture pipeline**, without React: `analyzePhotoSubject` → `buildTwoLayers` → (`buildAiCleanPlate`
  when something moves with Lock background on, the app's own rule) → `buildDisplacementField` → `V2GLCompositor
  .exportFullRes` (`src/engine.ts`, the hook's `usePhotoRetouch` steps one for one). Settings = the app's `V2Recipe`
  (`src/recipe.ts` turns plain JSON into it: body sliders, skin tone / warmth / smooth / glow, mesh cages, pins, push strokes,
  heals, zone overrides; clear errors, the panel's polarity).
- **For Claude: `edit.mjs`** (Node + headless Chrome through the bundled `playwright-core`; nothing to install):
  `analyze` (zones as fractions + a 10 %-grid picture with the zones drawn on it), a retouch with `--settings` / `--body` /
  `--skin` and `--preview` (before | after) / `--guides` (the grid, the zones, the mesh drawn), `batch`, `doctor [--warm]`.
  The AI files (MediaPipe, ONNX runtime, the MI-GAN model — the bucket answers only the app's origins, so the script fetches
  and caches them in `cache/`) come once, then it works offline.
- **For people: the page.** `edit.mjs serve --open` (launchers `Open editor.command` / `.bat`) serves `editor.html`: the
  Lightbox's real `usePhotoRetouch` (stage + Body · Mesh · Skin · Steps panel) in a plain frame with Open / drop / paste, Undo,
  Redo, Before, Reset, **Copy settings**, Download. Double-clicking `editor.html` works too, minus the AI background fill
  (CORS; it falls back to the fast fill as the app does).
- **Hand ↔ Claude:** Copy settings → `--settings file.json` gives a result **byte-identical** to the page's Download (checked).

## The one app change
`RetouchSession.settings?: () => unknown` (`lightbox/retouch/types.ts`) — the photo hook returns its recipe + moved zones.
Optional, additive, read only by the local editor's Copy settings. Nothing else in `src/` changed.

## Rules baked into the package
Originals never changed (the command refuses to write over its input; results are new files). Nothing uploaded, nothing paid.
`CLAUDE.md` in the zip tells an agent: look before changing, one small change at a time, look at the before | after, and use
body / mesh / pins / strokes on a character only for the change the person asked for (the no-warps rule is about content
Claude makes; this tool is for the fixes he asks for).

## Not done (asked in the thread)
- **Video.** The Lightbox's video editor (`useVideoRetouch`: Body · Face · Skin over the CRM's fx engine) is not in the zip.
  The pieces exist (`exportFx` + `exportProject`, the engine has an esbuild path: `workerFactory: null`), but it needs its
  own bundle and a long render test; the standalone page can't use a file:// Worker without a Blob. Next slice if wanted.
- Pasting settings INTO the page (the hook has no setter); Copy settings is one way.
- Tested in headless Chromium 158 (software GL) in the cloud only — not on a Mac with a graphics card.

## Check
`npm run edit-local:golden` (25: the settings parser), `edit-tool:golden`, `wan:golden`, tsc, eslint. Walks: analyze + retouch
+ mesh + batch on a 1050 × 1400 and a 2160 × 2880 picture; the page driven with a slider, the Mesh and Skin tabs, Download,
Copy settings (0 console errors served; the CORS error when opened as a file is the expected fast-fill fallback).

## 2026-12-23: the live editor's new detection and fill
After PR 541 the package was rebuilt on it: `src/engine.ts` now follows `usePhotoRetouch` again: her body-part map
(`segmentBodyParts` → `zonesFromPartMap`) fits head, breasts, waist, hips, thighs and arms, the map shapes the hole behind her
(`buildAiCleanPlate(…, parts)`), LaMa sharpens the squares her new shape uncovers before the export, and Height changes the
picture's own height. New `aiBackground: "quick"` / `--ai-bg quick` = without the sharpening, for trying amounts out. A batch
draws every picture in one renderer (a browser keeps about 16 WebGL contexts, so coming back to an early picture of a long
batch could find its context gone). The AI files are about 230 MB now (`cache/`, downloaded once). On a cloud processor a
picture takes about 25 s to read and about 20 s per sharpened square.
