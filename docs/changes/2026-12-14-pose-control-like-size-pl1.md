# PL1 · Pose control: Like picture 1 at 2K, 1.5K or 1K (2026-12-14)

**His words (16:12Z to 16:28Z).** He asked for the 6-new-pictures test at "seedream 1.5k and 1k" too
(pose-control-bench/six-new-elena-aria/). His verdict was "1.5k looks also great imo". Then: "should be choosable like
picture should also abide by 1.5k or 1k".

**What changed.**
- Pose control's Settings › Shape, with Seedream 5.5 Edit: while **Picture 1** (Like picture 1) is on, a **Size** row
  under it offers 2K · 1.5K · 1K. 2K is the default, as before. Each picture gets that size in its own shape: a 3:4
  picture gets 1776×2368, 1344×1792 or 864×1152, and a 9:16 one gets 1584×2816, 1152×2048 or 800×1424.
- The choice is `SwapSettings.likeSize`, written in the draft only when it is not 2K. Each run stamps it too, so Use
  again puts it back. Swap again keeps the size that run was sent at.
- Like picture 1 now picks from Seedream's own size list (`swapLikeFrom(opts, size)`, which keeps sizes up to
  4.63 MP for 2K, 2.61 MP for 1.5K and 1.5 MP for 1K). Before, it picked from the Studio's offered rows, and SZ1b's
  one-size-per-class rule hides 1.5K there, because 1344×1792 counts as "2K" by megapixels. This happens the same way in
  the press (`useSwapPress`) and in the Shape row (`ShapePicker likeFrom` now receives `field.options`).
- The folded Settings line says it: "Picture 1 · 1.5K · …" (`swapLikeLine`).
- The price follows the size (`seedreamEditUsd`). With 4 pictures, 1.5K and 1K are both $0.052 list ($0.0364 billed)
  and 2K is $0.067 ($0.0469). This matches Atlas's own /model/calculate quote. 1K saves nothing over 1.5K.
- Another picked model (PM1) shows no Size row under Like picture 1; its own resolution row says its size.

**To know.** SZ1/SZ1b (Adam's rule: classic size names only, one true size per class) is unchanged everywhere else.
A shape picked by hand still offers the Studio's sizes (4K · 2K · 1K for 3:4). "1.5K" is shown only in this Like picture 1
row, because the owner asked for it by that name. The Previs map stays at 1K.

**Gates.** tsc 0 · eslint on the changed files 0 errors · character-swap golden 403/403 (11 new PL1 checks, 1 repin:
the draft round trip with `likeSize: "2K"`) · studio:play 143/143 · describe-generate 82/82 · character-swap-video
225/225 · size-class 37/37 · setting-help 29/29 · happywan 45/45 · wan 7/7 · build clean. Not walked logged in (no app
env in this container).
