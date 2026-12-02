# 2026-12-02 · Nano Banana in Image Studio: "Tick at least one video." + Resolution not showing

**Report (Bartolic):** picking Nano Banana in Image Studio says "Tick at least one video."; the Resolution can't be selected.

**Why**
- The team favourite "Nano Banana 2.1 Dev" is `google/nano-banana-2.1-developer/reference-to-image`. Atlas's
  reference-to-image makes pictures FROM A VIDEO: `video_clips` is required (1 clip), the pictures are optional extras.
  The picker tagged it "References" and "up to 14 refs", so it read like a pictures model. The error was correct.
- Resolution: the click did save (aria-pressed flipped), but the selected look (`.pg-seg button.on`) was scoped to
  `.st-settings`, a class the Studio no longer renders since the composer moved to `.cp-sets`. No segment looked picked.

**Change**
- `imageModeOf`: reference-to-image → tag "From video" (both MODE_ORDER lists know it).
- `placeMedia`: a required video list says "This model needs a video: add one, or pick a version that works from pictures."
- `playground.css`: the segment's button + on styles apply to `.cp-sets` (was the dead `.st-settings`).

For Nano Banana from pictures only, pick an **Edit** version (e.g. Nano Banana 2.1 Edit / 2 Dev Edit).
Goldens: studio-play 102/102 (repin: the Nano Banana 2.1 tags), blueprints 34/34; models / models-page fail the same
checks before and after (catalog count drift, unrelated).
