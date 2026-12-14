# SV1 · Saved: sort by Trending now, Trending (all time), Most viewed, Most liked (2026-12-14)

**Ask (Adam, 12-14):** sort the saves as the Trending Hub does, so the team sees the best reels among them and knows which to make first.

**The menu.** Saved newest (default) · Trending now · Trending (all time) · Most viewed · Most liked · Posted newest · Length. The four new
ones have the Hub's words, tips and rules: `lib/trending/order.ts` `orderIds`, called by `lib/saved/model.ts` `sortEntries`. `orderIds` gained
`ties: "given"` (ties keep the caller's order, here saved newest); the Hub's own calls don't pass it and don't change.

| Case | Answer |
| --- | --- |
| The numbers | `item.stats`, what the tile shows; they come with the list, nothing arrives later |
| No multiplier / views / likes | last, saved newest first |
| No multiplier in the whole list (carousels alone) | views per hour since posting, as in the Hub |
| A picture of a post | its post's numbers |
| Outputs | their block under the reels, saved newest |
| Pages still loading | the grid stays in Saved newest, then takes the order once; a page that fails: what is in is ranked |
| A write (move, remove) with over 1,000 loaded | the whole window is read again before it shows; the order doesn't jump |
| `?sort=` unknown | Saved newest |

**Not changed here.** "Posted newest" sorted by the day the reel was added to the Trending Hub: fixed by SV2 (`2026-12-14-sv2-saved-viral.md`), with the
missing ↗ of the followed profiles' reels.

**Files.** `lib/trending/order.ts`, `lib/saved/model.ts`, `components/saved/` `savedSort.ts` (new: words and tips) `SavedPage.tsx` `useSaved.ts`.
**Gates.** `saved:golden` (sv1); in a browser on fake data, 2,600 reels included: `scripts/saved-filters-walk.mts` (14 to 16). **Migration?** No.
