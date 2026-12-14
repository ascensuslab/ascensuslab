# PL2 · Pose control: 4K · 2K · 1.5K · 1K in every size row (2026-12-14)

**His words (16:46Z, with a screenshot of a hand-picked 3:4 whose Size row read 4K · 2K · 1K).** "doesnt show 1.5k", then
"why does picture not have 4k then?"

**What changed.**
- **Shape picked by hand (Seedream 5.5 Edit):** the Size row offers Seedream's own sizes, which are 4K · 2K · 1.5K · 1K in
  every one of its 8 shapes. The Studio's one-size-per-class rule (SZ1b) still applies everywhere else; it names 1344×1792
  "2K" and hides it. `ShapePicker ownSizes` gives the list and the names (`seedreamSizeName`, by Seedream's tiers:
  ≤ 1.5 MP 1K, ≤ 2.61 MP 1.5K, ≤ 4.63 MP 2K, above that 4K). A size picked from it stays as picked, where the Studio's
  rule would read a hidden one as its class's. The press sends it as picked (`useSwapPress handSize`). The folded line
  reads "1.5K · 3:4" (`swapHandLine`).
- **Picture 1 (Like picture 1):** 4K joins 2K · 1.5K · 1K (`SWAP_LIKE_SIZES`). 4K is Seedream's largest size in the picture's
  shape (3:4 → 2448×3264), at $0.111 list with 4 pictures. 2K stays the default.
- Another picked model (PM1) is unchanged: its own rows, the Studio's rule.

**Gates.** tsc 0 · lint 0 errors · character-swap golden 409/409 (6 new PL2 checks, 1 repin: the sizes list now starts
with 4K) · studio:play 143/143 · describe-generate 82/82 · character-swap-video 225/225 · size-class 37/37 · setting-help
29/29 · happywan 45/45 · wan 7/7 · build clean. The Shape row was rendered server-side with Seedream's schema sizes:
a hand 3:4 shows Size 4K 2K 1.5K 1K (1344×1792 pressed when picked), and Picture 1 shows the same four. Not walked logged
in (no app env in this container).
