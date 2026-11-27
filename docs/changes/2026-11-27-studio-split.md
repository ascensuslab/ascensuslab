# SP1 · Image Studio and Video Studio (2026-11-27)

**Why.** Bartolic: "to make it less confusing we will reorder create to be image/video but lets keep playground what it
is playground is still playground but we make then studio for video and studio for images seperately, ame app same
evertyhign just organized better".

**What.** The one Studio page (`StudioPlay`) is now two entries, the same page with a `studio` prop:

- **/studio/images** — "Image Studio": the model menu lists picture models only (`ModelMenu kind="image"`), Seedream
  5.5 to start, the Carousel button in its bar.
- **/studio/videos** — "Video Studio": video models only, Wan 3.0 Prime to start.
- Each keeps its own page between visits (`studio-play:v1:image` / `:video`; the old `studio-play:v1` seeds both, a
  model of the other kind swapped for that Studio's own) and shows its own tries ("Your tries" keeps a try whose model is
  of its kind — the catalog's `kind`, passed from the server page, else the id, `studioKindOf`).
- **/studio** (bookmarks, "Open in Studio" links `?open=<run>`, the Templates page's `?template=`) opens the Studio used
  last (images the first time) with its address kept; a try of the other kind moves on to its own Studio.
- "Make a video with Wan 3.0 Prime" on a picture try now opens the Video Studio with that picture first.
- **Create menu**: Image Studio · Video Studio · Edit · Carousel · Playground · Blueprints (`shell/dest.ts`; new strip
  page `studio-video`). The Playground is unchanged.

**Goldens.** `studio:play-golden` 29 → 32. `shell-ui-golden` and `models:page-golden` repinned for the two tabs (the
tab list, the Create group, the group titles, the phone sheet). No migration, no paid run.
