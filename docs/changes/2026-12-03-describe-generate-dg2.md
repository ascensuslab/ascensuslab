# DG2 · Describe & generate: two plain drop fields (2026-12-03)

**Asked (the owner):** "in describe and generate the references shouldnt already be there it should just be like a drop
field like it is for seedream 5.5, there should be like 2 drop fields one for images we wanna describe and generate with
bulk and then one for model references, we dont need the model references to be present cause we already have easy
access on library and her photos on the right"

**Built**
- The bar has two fields in the plain model's look: **To describe** (Character swap's place, bulk as before) and
  **References** ("+ Drop references here, or add · n of 8"). The References field starts empty. No tile grid of her pictures and
  no default pick ("Her defaults" is gone).
- How a picture gets in: a drag let go over a field lands in that field. + on a Library picture or one of Her photos (or
  a drag let go elsewhere on the bar) goes to References. Trending, Saved, tries and uploads go to To describe.
  Mechanism: `BarPlace.prefers` (lib/studio/source.ts, read in source/useBar `land`), plus `SlotGroup.place`, so a whole
  group is a drop target (`data-bar-place`).
- References are numbered in order (Seedream's Image 1, 2 …, named to Neon in that order); × takes one out. A click on the
  empty tile opens Her photos.
- Settings keep each reference with its name (`url<TAB>label` lines); an older draft's bare URLs still read.
- Generate is off until at least one reference is in ("Add at least one reference").

**Gates:** tsc 0 · lint 0 errors · describe:golden 27/27 · character-swap 292/292 (K repinned to `SWAP_PLACE`) ·
character-swap-video 222/222 · studio:source-golden S "places registered" repinned (W and "S an aimed drop" fail on
main too) · wan:golden 7/7.
