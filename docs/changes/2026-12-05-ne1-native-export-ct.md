# NE1 · Native Export before Content Tracker import (2026-12-05)

## Ask
Run **NATIVE EXPORT** (fresh visual/audio re-encode + iPhone camera-roll EXIF/GPS/MakerNote metadata for images and QuickTime metadata + `stsd` Apple signature patch for videos) before exporting Lab outputs to the Ascensus Agency Content Tracker, with configurable settings such as Country/Region.

## Decisions (Daniel, 2026-12-05)
1. **On by default, with a toggle to turn it off** inside the *"Send to the Content Tracker?"* dialog.
2. **Remembered per character** in `characters.settings.native_export` (same pattern as `ct_model` — no DB migration needed), pre-loaded on dry check and overridable per send.
3. **Dialog layout:** Country, City, and Device visible up front; Publish target, Enhanced video export, Temporal blend pass, and Remove audio under an expandable **More settings** disclosure.
4. **Originals stay sacred:** stored generation files are never modified; the Trigger.dev worker writes each exported `IMG_XXXX.jpeg` / `IMG_XXXX.mov` copy to `ct-native-exports/<account>/<runId>/IMG_XXXX.<ext>` on R2, then calls the existing Content Tracker CRM `import` endpoint with that URL and filename.

## Files
- **Native Export engine (TypeScript):** `src/lib/nativeExport/{profiles,synth,makernote,signature,advanced,render,exif,engine}.ts`
  - Client-safe `profiles.ts` (4 iPhone profiles, 8 countries / 43 cities, 8 publish targets, option validation).
  - Embedded Apple MakerNote templates (`mn-iphone16pro`, `mn-iphone17pro`) patched in place (`RunTime`, `AccelerationVector`, `PhotoIdentifier`).
  - Automatic `h264_videotoolbox` (macOS) / `libx264` (Linux Trigger.dev worker + fallback) + binary `stsd` header patch (`VendorID='appl'`, `CompressorName='H.264'`).
- **Worker & Trigger config:** `trigger.config.ts` (`aptGet({ packages: ["libimage-exiftool-perl"] })` alongside `ffmpeg()`), `src/trigger/ctNativeExport.ts` (`ct-native-export`, concurrency 4, maxDuration 900s), `src/lib/ctExport/nativeDispatch.ts`, `src/lib/ctExport/nativeWorker.ts`.
- **CT Export backend:** `src/lib/ctExport/{model,server,route}.ts`, `src/app/api/ct-export/status/route.ts`
  - Dry check returns `nativeExport` from `characters.settings.native_export`.
  - Send persists updated settings per character, skips items already in CT, resolves `names` against `models` synchronously before enqueueing, and enqueues Trigger.dev.
  - Status merges in-flight / failed Trigger.dev runs for outputs not yet seen by the CRM.
- **Send dialog UI:** `src/components/ctExport/{NativeExportFields,CtDialog,useCtSend,api}.tsx/.ts`, `src/components/ctExport/ctExport.css`.
- **Tests:** `scripts/native-export-golden.mts` (`npm run native-export:golden`), `scripts/ct-export-golden.mts` section `(p)`.

## Migration?
None. Per-character settings live in existing `characters.settings.native_export` (JSONB), and in-flight status uses Trigger.dev run tags (`ct_ne_<account>`, `ct_lab:<labId>`).
