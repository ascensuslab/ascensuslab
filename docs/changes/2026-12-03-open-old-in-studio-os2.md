# OS2 · Old generations open in today's Studio (2026-12-03)

**Ask (Bartolic):** "old generations, if I open them in Studio, it's gonna open an old, ruined version of the old Studio …
find all these generations and just adapt them to be whatever the final model is … some of them were imported and some
of them are just old generation."

**Survey (read-only, production, 2026-12-03):** the completed rows without a Studio stamp are: Qwen 2.1 swaps (≈ 560, some
from builtin:image runs), old Wan bar videos (≈ 160), model runs of every kind — builtin:video Wan rows, the imported
reels (`import:<batch>`, 147), the reels pipeline, Playground / agent rows (≈ 1 300) — old carousel slides with no run
(≈ 1 760), upscales (≈ 80) and the old RunPod rows (Krea i2i / t2i / grid / faceswap, Wan 2.2 "video": ≈ 330).

**What changed (no data rewritten — rows are read and adapted when opened):**
- `lib/studio/fromGeneration.ts` (pure): `draftOfGeneration(row, base)` → the Studio's draft. A model run → its model,
  our own copies of its files in order (`run.inputs`, not the provider's `sent`), the sent prompt with the composer's
  tags (`normalizeTags`: @Image1 → @img1), the settings it took. An old Wan bar row → Wan 3.0 Prime with its uploads in
  order, its prompt and settings. A Qwen swap → **Character swap** (what replaced it) with the swapped picture in its
  place and her as the character. An upscale → its upscaler with the source video. An old RunPod row → the Studio's
  default model of its kind with its picture(s) / clip and its real prompt.
- `fromRow.studioTargetOf` / `studioTargetOfRun`: every such output's "Open in Studio" = `/studio/images|videos?from=<id>`
  (History's run rows of builtin image / video / seedance runs and imported reels too). An old carousel slide with no run
  → the Carousel engine with its picture of her (`?engine=carousel&photo=&for=`). Audio runs have no Studio: no button.
- `StudioPlay`: `?from=` loads the row (and its run) with `openFrom.loadFrom`, builds the draft, moves to the other
  Studio when the model is the other kind, and puts the output in the strip as a try (its run, or the row itself).
  `useTries` reads a try by a row's own id too, and a run's step rows (`final: false`) never stand for its result.
- `/studio/wan|seedance|image` is no destination: the route redirects (`legacyStudioTarget`): `?from=` → today's Studio,
  `?reel(s)=&for=` → the Video Studio's Character swap, `?photo=trending:<id>` → the Image Studio's Character swap. The
  Trending panel's and Do manually's links go there directly. The old Studio's code is dead now; removing it is a
  separate slice.

**Goldens:** studio-play (OS2 block: the three real fixture rows + upscale, RunPod, carousel, old addresses — note the
golden itself currently stops on main at FramePick's CSS import, unrelated; the block was run on its own, 7/7),
feed-ui (o) + history-ui OS repinned to `?from=` and the "Open in Studio" label, studio-ui A / SR1 + trending-ui (r)
repinned to Character swap's hand-off. Pre-existing on main and untouched: studio-ui SR1 door render, trending-ui (p).

**Not done:** no logged-in walk (no app env in the cloud container): check one old Wan video, one imported reel and one
Qwen swap after it ships.
