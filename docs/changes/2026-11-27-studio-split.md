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

## SP1b — Create is just Image and Video; Playground is its own tab (same day)

**Why.** Bartolic: "When you go to "Create," you either want to do "Image" or "Video"; there is nothing in between …
"Edit" and "Carousel," this should go specifically into "Image." … "Playground" should be a separate tab … put
"Playground" between "Media" and "Training Hub."" and "everything is just one hover away".

**What.**
- **Top tabs**: Feed · Create · Media · Playground · Trending Hub (desktop strip and the phone tab bar, now five).
  Playground is a plain tab (`STRIP_MARKS.playground`, a flask), no longer in Create.
- **Create** opens two rows, **Image ›** and **Video ›** (`CREATE_SECTIONS` in `shell/dest.ts`). Hovering (or
  focusing) a row opens its flyout beside it: Image = Image Studio · Edit · Carousel; Video = Video Studio · Blueprints.
  A tap on the row itself opens its first page (Image Studio / Video Studio). The tab reads "Create · Video Studio"
  etc. as before.
- **Phone**: the Create sheet shows "Image" and "Video" headings over their rows.
- **Blueprints** sits under Video: both blueprints there today (General, Anna walking) end in a video. Image-only
  blueprints would be new work — asked Bartolic.

**Goldens.** `shell-ui-golden` 147/147 and `models:page-golden` 320/320 repinned (five tabs, the two-part Create, the
Playground tab on the phone bar). No migration, no paid run.
