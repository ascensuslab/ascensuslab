# NE1b · Native Export polish (dark selects, Display P3 ICC, no Lavc comment, iPhone frame size)

**Date:** 2026-12-05
**Triggered by:** Production verification of NE1 (four findings reported by agency side).
**No SQL migration needed.**

## Fixes

1. **Dark-theme `<select>` readability (`src/components/ctExport/ctExport.css`):**
   - `.ct-ne-field select` and `.ct-ne-switch::after` previously referenced `--m-bg` (not a token in `hairline.css`), falling back to `#fff` behind light `--m-ink` text in dark theme (white on white in Chrome). Switched to `var(--m-solid,#fff)` and added explicit `.ct-ne-field select option` styling.
2. **Removed FFmpeg `Lavc…` JPEG comment (`src/lib/nativeExport/render.ts`, `exif.ts`):**
   - Added `-fflags +bitexact -flags:v +bitexact` to `buildImageCommand` (matching the video commands) and `-Comment=` to Pass 1 of `writeImageExif`.
3. **Embedded Apple Display P3 ICC profile (`src/lib/nativeExport/icc.ts`, `render.ts`, `exif.ts`):**
   - Embedded the standard 536-byte Apple `Display P3.icc` profile inline (base64, zero filesystem dependency on Trigger.dev Linux workers) and attached it via `-ICC_Profile<=...` in `writeImageExif`.
   - Added `colorspace=iall=bt709:iprimaries=bt709:itrc=srgb:irange=tv:primaries=smpte432:trc=srgb:space=bt709:range=pc` in `buildImageCommand` so sRGB pixels convert accurately to Display P3 with no oversaturation or black/white clipping.
   - Note on `EXIF:ColorSpace`: genuine iPhone Display P3 photos set `ColorSpace = Uncalibrated` (65535) alongside the embedded `Display P3` ICC profile per EXIF 2.32 (wide-gamut images cannot use `1 = sRGB`).
4. **Native iPhone photo frame dimensions (`src/lib/nativeExport/render.ts`, `engine.ts`):**
   - Added `resolveImageSize()` + Lanczos scaling: small AI frames (e.g. `896×1200`) upscale to genuine iPhone 12MP camera dimensions (`3024×4032` for ~3:4, `4032×3024` for ~4:3, `2268×4032` for ~9:16, `4032×2268` for ~16:9, `3024×3024` for ~1:1, or proportional 4032 long edge); images already ≥ 3024 px on their long edge are never downscaled.
   - `writeImageExif` now receives the exported `[outW, outH]` so `ExifImageWidth`, `ExifImageHeight`, and `SubjectArea` match the exported `3024×4032` JPEG.

## Verification

- `npm run native-export:golden` — all unit + live `ffmpeg` + `exiftool` checks pass (`896×1200` → `3024×4032`, `Display P3` ICC, `Apple Computer Inc.`, `ColorSpace: Uncalibrated`, `Comment` absent, `--m-solid` CSS)
- `npx tsc --noEmit` — 0 errors
- `npm run lint` — 0 errors on touched files
