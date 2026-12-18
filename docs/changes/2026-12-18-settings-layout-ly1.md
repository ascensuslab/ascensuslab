# LY1 · Studio: every model's settings in one layout — 2026-12-18

**Asked (Bartolic, 12-17 16:52Z):** "every model needs to have good-looking settings, and especially aspect ratio needs
to be shown with squares … the aspect ratio we always gonna use, like 3x4 automatic, 9x16 … and then you can also expand
to see more of them, more niche ones, like 9x20 … Grok has num images, and ChatGPT has N … we need to have a uniform way
to display all these settings … each time you click a new model, there's a new UI of the settings." Designs shown on the
canvas (https://claude.ai/artifact/NJiFYPfqiXAgahMCgTvnrh); 12-18 04:08Z "yeah i love it", "go ship this".

## What changed (only how the rows are shown: the values and what Generate sends are the schema's own, the 12-04 rule)

- `lib/studio/settingsLayout.ts` (new, pure): each schema name gets one place and one name. The open Settings always go
  **Quality · Shape · Resolution · Pictures · Duration · Sound**, then a model's other everyday rows, then **More
  settings** (closed to start) with the rare ones in one fixed order (Format, Frame count, Background, Thinking, Web
  search, Image search, Input detail, Complexity, Moderation, Watermark, Return last frame, Draft, Prompt rewrite,
  Negative prompt, Link, Top p, Temperature, Safety checker) and the Seed. The option words are written alike (auto →
  Auto, png → PNG, xhigh → XHigh, 1k → 1K, 768P → 768p); a resolution reads low to high; a short menu (≤ 6 options)
  is buttons (GPT's Quality was a menu, Grok's buttons). `n`, `num_images`, … are **Pictures**; a size made only of
  tiers (Wan 2.7 Pro) is Resolution; a model with no such setting has no such row (no count control is added).
- `ShapePicker` `slots` (the Studios only; the Playground is unchanged): rectangles in fixed places — pictures Auto
  3:4 9:16 2:3 1:1 4:5 16:9, videos Auto 9:16 3:4 1:1 4:3 16:9 21:9 — a shape the model lacks greyed in its place,
  the rest behind **+N** (a second row; open by itself while the shape picked is one of them; closed, +N names it).
  Auto = the model's own auto / adaptive, else Like picture 1 (then GPT's own Picture 1 is under +N as "Pic 1"). The
  note under it: "Like picture 1 · 3:4" or "The model picks the shape". A size list (GPT Image, Seedream) shows its
  tiers as the **Resolution** row, low to high, a tier the shape lacks greyed; a shape change keeps the tier, else the
  nearest. Grok's 9:19.5 is its own tile (it was read as 9:20 and hidden in it).
- `composer/LayoutRows.tsx`: **Pictures** = − n + with "per press · up to N"; **Duration** (a list of lengths) = Auto
  (the reference video's) · Smart (where the model has it) and one slider over the lengths with the length it sends (a
  range Duration keeps its RangeControl). `PromptFoot` draws the layout; Quality stays pinned (ST6).
- Generate reads **Generate N** when a press makes N pictures (StudioPlay). The folded Settings line reads the main rows
  in the layout's order ("High · 4K · 3:4 · 3 pictures"); a count of one is left out.
- Phone: the foot's column no longer wraps (a wrapped column took its widest row's width and pushed GPT's foot past the
  screen); labels 72 px, buttons tighter.

## Gates

tsc 0 · lint 0 errors · wan 7/7 · settings-layout (new) all ok on 103 catalog models (each row once, values untouched,
the order, Pictures only from the schema, the team's 9 models pinned) · studio:play 149/149 · models-page 312/312 ·
size-class 41/41 · playground-grid 52/52 · settings-line: the one red ("a shape never picked … 4K · 3:4 · png · auto")
is red on main too · `next build` clean. Look: the real `PromptFoot` with the catalog's schemas on a throwaway dev page
at 1440 light + dark and 390 (0 console errors); the signed-in walk was not done — the walk account's password is
refused (stale), so the real Studio page was not opened signed in.
