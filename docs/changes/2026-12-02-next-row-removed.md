# 2026-12-02 · The tries' Next row is gone (Image and Video Studio)

**The owner (Bartolic, 01:28Z):** "you can also remove the little 'use this picture, use in carousel, make a video with
Wan 3.0 Prime' feature. This is very useless; nobody will use this, so just remove it."

**What went:** the "Next" row under a finished try — Use as a picture · Use in Carousel (CB2) · Cut-out · Make a video
with Wan 3.0 Prime — on a plain model try (StudioPlay), a Character swap try (SwapTry) and a Carousel slide in focus
(CarouselTry), with the props and page handlers only it used (`toCarousel`, `asPicture`, `togglePic`).
**What stays:** Character swap's draft row (the change line + Swap again / Try it again), the tools' own rows (Keyframe →
Use in Character swap, Draw, Cut-out, Depth map — the owner named the picture tries' row; ask before removing those),
dragging a try into the bar.
Golden: character-swap's CB page check now asserts the row is absent (241/241).
