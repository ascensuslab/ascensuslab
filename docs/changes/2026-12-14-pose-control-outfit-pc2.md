# PC2 · Pose control's outfit works like Describe & generate's clothing — 2026-12-14

**Asked (Bartolic, 12-14 12:30Z, project chat, with a screenshot of the live bar: 2 pictures in Bulk, References, the
Outfit group holding a Library outfit):** "outfit should work underneath like describe and generate".

## What changed

- **Under each picture its outfit slot** (Describe & generate's DG4 clothing slot, `PicSlot.under`), optional: empty =
  her clothes come from that picture. PC1's single Outfit group is gone. A picture let go over a slot lands in it; a click
  on an empty slot opens the Library and the next + lands there; a Library outfit + with no slot picked goes under every
  picture that has none yet. Kept in the draft as `outfits` ("picture<TAB>outfit<TAB>label" lines, like
  `clothing`), only for the pictures still in the bar (`swapOutfitsIn`); the run's stamp keeps it under its picture, so
  Use again puts it back there.
- **The writer sees the outfit** (Gemini 3.8 Flash): the outfit is the last picture it is shown, and its ask gets
  Describe & generate's clothing line (`templates.ts writerOutfitLine`: describe this outfit in full where her clothes
  are described, never the photo's clothes; everything else from the photo). Seedream still gets it last, the opening
  naming its Image number and its Library words (`pcOutfitLine`, now "never the clothes of the photo").
- Bulk: each picture's run sends its own outfit; the one Note goes to every run. Generate's price counts the outfit
  picture for the pictures that have one.

Gates: tsc 0 · lint 0 errors · character-swap 356/356 · character-swap-video 225/225 · describe 82/82 · studio:play
143/143 · studio:source 73/73 · live-steps 24/24 · build. No paid run.
