# SL5 · Saved: a tile says WHO saved it (and who made it), a press shows WHERE (2026-12-16)

**Ask (the owner, 12-16 10:06Z, a screenshot of Saved › Valentine › Our generations where every output said
"Generations" top right):** "Here we need to see who made it and who saved it. We don't need it to show that it's saved
in generations, we just need to see that it's saved. We really don't need it to show where it's saved. That's beyond
useless. … All pictures obviously have to have who generated it, but then we also, instead of where it's saved, show
who saved it. And then if you click on that button, it will show where it's saved."

**Before:** SL1's folder tag — each tile in Saved named the folder it sits in ("Generations", "Biker girl", +N), hidden
for a tile saved in the open folder itself. Who saved it showed only in the reel tag's hover; who made an output, nowhere.

**Built (the Saved page and the Studio's Saved — one view, SL2):**
- **The saved tag = who saved it + the day**, on every reel, picture and output (`SavedPage savedByTagOf`: the team's
  `saverOf` → `savedTagOf`; no one known — one person's account, or a save from before saved_by was stamped (11-08) —
  "Saved · 15 Dec"). Never the folder. Its tip: "Saved by Daniel · 15 Dec / Click to see where it is saved".
- **Who made it**: every finished output, the Feed's FT1 tag bottom left (`withByTags` + `byTagOf`, the maker = the
  page's `makers`, team mode only, as in the Feed). Reels are from Trending: they have no maker.
- **A press on the saved tag** opens `components/saved/SavedWhere.tsx` (the `AnchoredPop` menu glass): "Saved in", one
  row per folder — its path, who saved it there and the day; a row opens that folder (in the Studio: inside the
  Studio, kept as its query). It shows the view's own saves at once, then every pointer from a direct read
  (`lib/saved/whereRead.ts readWhere`: `saved_items` by `generation_id` / `item_id` under RLS `acting_account_id()`,
  indexed; a picture of a post = its `media_index` only). Not in Select mode, not in the Trash.
- The reel tile is a `<button>`: its tag is a `span role="button"` (TileTag `inside`), so no button sits in a button.
  The output's tag stays FeedTile's `button.fd-svd`; `saved.css` gives back its type under `.tr-root button`.
- Narrow tiles keep the **name** whole and drop the day (an output under 140 px; a reel under 230 px, where the mix
  tile's numbers share the foot). Under 83 px the bookmark alone (SV1's rule), still pressable.
- Gone: `wheresOf`, `whereTagOf`, `whereOf`, `SAVED_COPY.inTip`. The narrowing line now reads "Everything inside {name}
  and its folders that matches. A tile's Saved tag shows where it is."

**Live data (read 12-16):** the team account has 2,588 reel saves (1,622 without a saver: before 11-08) and 174 output
saves (17 without); 10 saved outputs have no maker (`started_by` null) — those show "Saved · day" / no made-by tag.

**Not changed:** the Feed (All generations) still shows the folder on its saved tag (SV1, a click = the picker).

**Checks:** `npm run saved:golden` 402/402 (+13 `(sl5)`), walks `saved-cards-walk.mts` 30/30 (team mode `?team=1`: who
saved, who made, the popup, a row opens the folder, the phone, one person = "Saved"), `studio-saved-walk.mts` 33/33
(2b: the popup in the Studio), saved-filters 73/73, saved-drag 30/30; feed:ui 349, trending:ui 352, studio:source 73,
studio:keep 51, unified-studio 39, library:ui 196 green. Screens: /mnt/project-files/saved-logic-1216/sl5-*.png.
