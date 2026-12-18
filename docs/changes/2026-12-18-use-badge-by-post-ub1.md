# UB1 · The use badge counts the post, whichever id it came by — 2026-12-18

**Asked (Bartolic 12-18 06:56Z):** "it doesnt show when video has been done and it has some generations in
trending/profiles or anywhere else in trending beside the main trending page … it should show if the video has been
generated same way the generation icon and how many times".

## Why

The ✦ badge counts the runs that name a tile's item id (`params.originals`, `"<item id>#<n>"`). The same reel reaches us
under two ids: the Telegram push in the Trending tab (`-100…:7638`, its `original_url` the post) and the creator's
library item (`profile:instagram:Df2TTRvMe-y`). A run made from the Trending tab named only the push, so the same reel
in her profile's library (and in All content, Saved) showed nothing. Live, 12-18: 131 push ids used, 126 of them name an
Instagram / TikTok post. Example: @grace.garrity's reel Df2TTRvMe-y, one run from the Trending tab, no badge in her
library. Badges made FROM a library did show there (@mikkimouse404's posts: 11 badges).

## What changed

- `lib/trending/postKey.ts` (new, pure): `postKey`, `postKeyOfUrl`, `postKeyOfItem` moved out of `lib/trending/marks.ts`
  (it re-exports them; Done marks unchanged) + `postKeyOfId` (a library id, as it is or as storage writes it).
- `lib/originals.ts`: `usesOf(rows, posts)` also keeps the runs by post (`byPostKey` "<post>#<n>", `byPost`) and each
  run's time (`atOf`); `runsOf(u, id, n, post)` = the id's runs ∪ the post's, newest first, each once (by default the
  post its id carries); `idsWithoutPost` = the stamped ids whose post is not known yet.
- `components/originals/useOriginalUses.ts`: after a read (and a live run) the push ids are looked up once through
  `GET /api/originals` (`readItems`, the By original view's read: 131 ids, one request, ~0.7 s, 144 KB on www) and their
  posts counted. Until it answers each tile shows its own runs, as before.
- `TrendingPage` (the Hub, the Studio's Trending) and `savedView.runsOfEntry` (Saved) pass the tile's post
  (`postKeyOfItem`). The Studio's "already made" line gets the library id's post by default.
- Not changed: All generations · By original still lists an original per id (a reel used under both ids is two tiles).

## Gates

tsc 0 · lint 0 · wan 7/7 · originals all passed (UB1 checks added) · originals-lookup 79/79 · already-made 82/82 ·
saved 420/420 · trending ui 354/354 · view 2435/2435 · trending-copy 62/65 and raw-done 176/179 fail the same on main
(Studio link / Library wiring, not this change) · build. Real data, the real functions (a local script over the live
runs + items): @grace.garrity's tile 0 → 1 run, 126 library posts gain the runs of their push.
