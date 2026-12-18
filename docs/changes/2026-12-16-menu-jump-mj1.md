# MJ1 · Pose control's Control list no longer jumps under and over its button — 2026-12-16

**Asked (Bartolic, 12-16 06:03Z, a screen recording of Image Studio › Pose control's Control dropdown):** "a lot of
stuttering here".

## What was wrong

The open list shows the hovered option's preview picture at its top. Since CS2 a still picture took its own height
(`.bp-mprev img{height:auto;max-height:249px}`) and the `<img>` was remounted per option (`key={shown.image}`). So on every
hover of a new option the new picture had no height for a few frames: the list was 141 px instead of 390 px, fitted under
its button, AnchoredPop's ResizeObserver placed it there, then the picture came in and it flipped back over the button.
The same on opening it. Measured on the real Menu (dev-only harness, Playwright, previews delayed 120 ms like a network):
14 position changes over two passes of the four options, 6–10 frames under the button each time.
Motion control's list (clips at a fixed 249 px) was already steady: 0.

## What changed

- `blueprints.css`: a preview picture is 249 px tall like a clip, before and after it comes in (`object-fit:contain`
  keeps the shape of a wider one). The CS2 three-panel "Both" picture that needed `height:auto` is gone since CS2/PC7.
- `bits.tsx` Menu: one `<img>` kept while the list is open (its `src` changes, so the last picture stays until the next
  is in, no blank box), and every option's picture is fetched as the list opens.

After: 0 position changes for both lists; the list opens straight over its button and stays there.

Gates: tsc 0 · lint 0 errors · character-swap 429/429 (the CS2 `<img key=…>` pin repinned to `<img src=…>`, one MJ1
check added) · native-export golden all passed · wan 7/7 · build clean. Not walked logged in (WAN_USER still 401).
