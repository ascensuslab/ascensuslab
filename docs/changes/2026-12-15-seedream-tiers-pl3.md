# PL3 · Seedream's own sizes everywhere (2026-12-15)

**Ask (Bartolic, 12-15 03:18Z):** "seedream 5.5 still doesnt have 4k, 2k 1.5k 1k ... like everywhere where seedream is
used it must show all of this ffs, why was this not the case like does atlas not offer this??"

**Why it was missing.** Atlas offers them. Seedream 5.5's size list (its Atlas schema) has, per shape, the largest size
and "the official presets of the 2k, 1.5k and 1k tiers": 3:4 = 2448×3264 · 1776×2368 · 1344×1792 · 864×1152. The app's
own size rule hid the 1.5K: SZ1b (Adam, 2026-11-30, `lib/models/sizeClass`) names a picture size by megapixels only
(≤ 2 MP 1K, ≤ 5 MP 2K, ≤ 20 MP 4K) and keeps one "true" size per class in a shape, so 1344×1792 (2.4 MP) counted as a
second 2K and was not offered. PL1 / PL2 (PRs 458 / 459) fixed it for Pose control only.

**What changed.**
- `FieldSpec.ownTiers`: `normalizeSchema` marks the `size` field of every `bytedance/seedream-…` model
  (`sizeClass.OWN_TIER_MODELS`). With it, a picture of more than 2 MP up to 2.61 MP is named "1.5K", a class of its own,
  so SZ1b never hides it behind the 2K. Every reader of the field passes it on (`classicSize` / `classicLabels` /
  `sizeChoices` / `offeredSizeField` / `offeredSizeValue` `tiers`): the Studio's shape picker and settings list, the
  engines that take a Seedream model, the Playground, Clean outfits' resolution, the History's model rows.
  Seedream 5.5 (edit and text-to-image): 4K · 2K · 1.5K · 1K in all 8 shapes. Seedream 5.0 Pro gets its 1.5K presets
  too. Every other model keeps SZ1b as it was.
- Picture 1 on a Seedream model gets a Size row (4K · 2K · 1.5K · 1K) under it: the value is `"match@<tier>"`
  (`play.likePictureAt` / `isLikePicture` / `likeTierOf`; `sentSettings` sends picture 1's shape at that tier via
  `likeShapeOf`; a tier the shape lacks = its largest). Plain `"match"` = the largest, as before. The folded settings
  line reads "Picture 1 · 1.5K". Pose control keeps its own Picture 1 row (likeSize, PL1).
- `showsOddSize` accepts "1.5K".

**Goldens.** size-class 37 → 41 (C / D / E repinned to the tiers; new: SZ1b unchanged without the flag, only Seedream
marked, Picture 1 at a tier, the folded line). studio:play 143, character-swap 410, describe 82, models:page 312,
history:ui 159, setting-help 29, outfit-clean 164, wan 7/7. Failing on main before this too: settings-line pin
"a shape never picked", clean-batch G handlers, draw "?tool=draw".
