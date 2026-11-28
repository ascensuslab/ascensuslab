# 2026-11-28 · CC1 · Carousel: drop a photo, pick her from a list

Bartolic: "the carousel tab needs to have drag and drop, and the character shouldn't be like a drop. It should be just
everything should be listed and you select it."

## What changed
- **Drop a photo on Carousel.** The Photo section of the inputs pane and the empty stage ("Drop a photo") take a dropped
  picture through the shared drop handler (`components/ui/useMediaDrop.tsx`, DD1): a file from the computer is uploaded
  as Add › Upload does, a picture dragged from another page of the app is used as it is, a link to another website is
  refused with the usual toast. The first dropped picture becomes the photo. The outline and the "Drop to …" / "Uploading
  n…" tag are the same as on Studio, Edit and Blueprints. The old stage-only handler (files only, no outline) is gone.
- **Every character listed.** Carousel's character dropdown (a button opening a popover / a sheet on the phone) is
  replaced by chips of every character, one tap picks her. Tapping her again keeps her chosen face.
- **One chip list in the code.** `components/ui/CharacterChips.tsx` is now the single listed character picker, used by
  Image/Video Studio, Blueprints' Reel step, the Studio's Add › Characters tab and Carousel (it was four copies of the
  same markup). `.bp-char` resets its own button look so it works outside `.bp`; the Carousel page loads blueprints.css.
- `useCarousel`: `askCharacter` / `closeAskCharacter` removed (they only opened the dropdown); `chooseCharacter` ignores
  the character already chosen.

## Checked
`tsc` 0 · eslint 0 errors on the touched files · `wan:golden` 7/7 · `next build` clean. No logged-in walk (see the
walk-login note); checked live after deploy.
