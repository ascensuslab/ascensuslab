# HT1: Height, shorter or taller (2026-12-22)

Bartolic, 12-22: "there must also be a way to make her shorter like somehow maybe even we like cut the image dimensions idk like
there must be a way to make her look shorter like select a zone and just kinda shorten it idk?"

The picture editor's Body tab (Lightbox and Studio) has a **Height** slider, last in the list (his word). `v2/heightMap.ts` (pure).

## What it does

One band of the picture, across its whole width, gets shorter or taller, evenly and with soft ends, and the picture gets that much
shorter or taller with it (his "cut the image dimensions"). At -100 the band loses 40 % of its height.

- **The band** is her legs until he drags his own: from just under the hips to her feet, or to the picture's end when they are cut
  off; with no legs in the picture, everything under her waist. **Zone** beside the slider shows it: drag an edge or the whole band.
- **Everything above and below the band is untouched**: the picture's height changes by whole pixels, so those rows are the
  original's own. Her face, chest and waist keep their size, her hands stay on what they hold.
- **Nothing is filled in and nothing is waited for**: no model runs for it.
- Lock background does not change it: the strip is shortened as a whole, her and what is behind her.

Tried first and dropped: only she moves, over the locked background. On the six test pictures her hands left the fence and the whole
of her old outline had to be filled.

## How it sits in the editor

It is the last thing done to the picture. Every other slider, zone, mesh point, pin and healed spot stays on the untouched rows; the
shader looks up which row a line on the screen shows (`uRows`), and the overlays and the pointer go through the same map (`seen` /
`from`). So Height can be moved at any time and the other edits stay on her. The saved file has the new height, the width stays.

## Checked

`edit-tool:golden` 76/76 (8 new), tsc, lint, `wan:golden`, build. In Chromium on the six test pictures at -50 and -100, looked at one
by one; dragging the band, a Head mask, the Mesh box, Show detected and Hold for original with Height on, light at 1440 and dark at
390; the downloaded file against the one without Height (rows outside the band the same).
Not checked: a logged-in walk in the app itself (no keys in this container).
Known limit: a straight thing that leans through the band (a fence bar at an angle) changes its angle there a little.
