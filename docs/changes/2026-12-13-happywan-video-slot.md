# 2026-12-13 · HW-ACC · plain HappyWan: a video goes to reference_videos

**What happened.** Bartolic's 14:15Z HappyWan try (opened from a Motion control try with "Open in HappyWan", run
b8c2f30f) failed at once: Atlas "The provider rejected a request parameter" (execution time 0). The sent payload had the
face-marks driver `.mp4` as the fifth entry of `reference_images` and no `reference_videos`.

**Why.** `acceptFromHints` (src/lib/models/schema.ts) read HappyWan's `reference_images` x-accept
(".jpeg,.jpg,.png,.bmp,.webp,.heic,.heif,.tiff,.gif") as **any**: ".heif" wasn't in the endings table and an unknown
ending counted as "any". `placeMedia` puts each file into the first field that takes its kind, so the video landed in
the pictures list. Any video added to plain HappyWan in the Studio hit this, not only Open in.

**Fix.** heif / jfif / tif added to the endings table, and an unknown ending beside known ones no longer makes a slot
"any" (a list of only unknown endings, ".docx,.pdf", still does). Over the 127 file fields in the schema fixtures only
HappyWan's `reference_images` changes (any → image).

**Checked.** `models:golden` 188/188 (two new: HappyWan's lists by kind; a Studio send puts the video in
reference_videos); a replay of the failed run's Open-in draft through `buildStudioInputs` now sends the video in
`reference_videos`. settings-line 1 red = same on main.
