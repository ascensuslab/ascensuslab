# PS1 · The Playground shows sizes as ratios, for every model (2026-11-27)

**Why.** Forwarded by Bartolic (a teammate's message on a screenshot of Seedream v5.5's Size menu, 2048*2048 ·
2368*1776 · …): "can you change so in the playground it always show the format in normal size like 16:9 etc...
automatically for all models? for now it only does this for some models like wan". Wan read as ratios only because its
options are ratios ("16:9"); Seedream's and other models' are pixel sizes.

**What.** In the Playground (`InputsPanel`'s `Setting`), any setting named size / aspect_ratio / ratio whose options are
shapes (`isShapeField`: "2816*1584", "1584x2816", "9:16") is the Studio's `ShapePicker`: one rectangle per ratio, drawn
in its shape, the ratio under it ("16:9"); when a ratio has several sizes (Seedream: 2816×1584 · 2048×1152 · 1424×800) a
row of them sits under the rectangles, largest first, and switching ratio keeps the same size rank. An option that is
not a shape ("adaptive") is a dashed rectangle. The exact option value still goes out (`"size":"2816*1584"`).

- Automatic: the ratio comes from the model's own options (`ratioOf`), no list per model.
- `ShapePicker` gains `noPicture`: no "Picture 1" choice in the Playground (unset = the model's own default).
- The shape CSS moved from `studio/play/play.css` to `playground/playground.css` (the Studio, Edit and Playground pages
  all load it).

**Goldens.** `models:page-golden` repinned: the Ratio row is no longer a menu (menus = Resolution, Duration; phone native
pickers 3 → 2) + one check for the shapes. Its "strip: the eleven tabs" check already fails on main (not this slice).
No migration, no paid run.
