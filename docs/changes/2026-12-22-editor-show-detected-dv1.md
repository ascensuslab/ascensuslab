# DV1: "Show detected", and the editor in the site's own look (2026-12-22)

Bartolic, 12-22, after trying SF1 on his Mac: "looks super good ngl love it can we improve the ui a little bit and how it looks
when loading more in our website style and also id like to see the detection like show detected button or something which
shows what is been detected".

## Show detected (the picture editor, Lightbox and Studio)

A button on the stage, beside the zoom. It colours her part by part, with a name beside each: Head, Neck, Shoulders, Breasts,
Arms, Waist, Butt / Hips, Thighs, Legs, the nine sliders of the Body tab.

- `v2/partView.ts` (pure): `viewIds` says which slider's part each pixel of her is, from what the sliders already use (the part
  map, the detector's breast boxes, the fitted zones, the cut-out). A part that sits wrong here is a slider that moves the
  wrong place, so it is also the way to check a picture. `detectedView` draws it smooth at 1024 px, `paintView` colours it,
  `placeLabels` puts the names beside her without overlaps.
- The compositor lays the colours on the edited picture (`uInspect` 3, `uParts`), so they follow every slider. They come down
  the picture once as the button is pressed (not with reduced motion).
- Pointing at a slider lights up its part; the others step back.
- No model runs for it: the map is there once the picture has opened. On a phone the button starts it.
- Never in a saved or downloaded file (the export draws with `inspect: 0`).

**A misreading it showed, fixed for the sliders too** (`dropLoosePatches`, `v2/partMap.ts`): a patch of head or leg lying loose
inside her, away from its own part, takes the part around it (a "lower leg" in the middle of a thigh on the beach picture, 2,201
map pixels). Arms are left alone: a hand on her belly is a loose patch too. The fitted zones of the six test pictures did not
change.

## The look (`lightbox.css`, "Edit V2")

- Loading: the running-jobs tray's look (popup glass, status dots, the 2 px `ProgressBar` with a download's real number or its
  shimmer) instead of the black card. While a picture opens it lists every step; later only what an edit or a save started. The
  picture itself is there, stepped back, from the first moment instead of an empty stage. Under the steps it says "You can keep
  editing" from the moment her sliders work (Bartolic, 12-22), not while a save runs.
- Sliders: the Playground's (4 px track, ink knob), the ink running from the slider's rest to its knob (`sliderFill.ts`). The
  video editor's panel uses the same.
- The top card: rows of one height, View (Picture · Cut-out · Background) and Background fill (Quick · AI); the explaining
  sentences are tooltips. The status line shows only when something is wrong.
- Mask appears with its row under a mouse; always on touch, or while a mask is at work.
- Tokens instead of fixed blues.

## Checked

`edit-tool:golden` 61/61 (7 new), tsc, lint, `wan:golden`, build. The colours were drawn for all six test pictures and looked at. In
Chromium on one of them, light and dark at 1440 and at 390: no console errors, 60 fps while dragging with the colours on; memory as in SF1 (1.56 GB at most, 0.4 GB at rest).
Not checked: a logged-in walk in the app itself (no keys in this container).
