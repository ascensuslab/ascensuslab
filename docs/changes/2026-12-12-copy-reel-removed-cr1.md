# CR1 — "Copy this reel" leaves the Lightbox (2026-12-12)

**Ask (Bartolic, 12-12 16:31Z):** "Copy this Reel" in the Lightbox: will it spend and generate? "This should only be possible
in Studio … you don't really have any control if you just click Copy this Reel." Answered from the code in the thread
(the click opens the Copy sheet with a dry-run price; its Queue is the one press that spends, Gemini "Who is who" +
Wan 3.0 Prime on his key, with no look at the prompt first). **His card pick (17:14Z): "Remove it from the Lightbox"** —
the button, its `c` key and the sheet go; "Do manually in the Studio" stays as the one way out of the Lightbox.

## What changed
- `Lightbox.tsx` (desktop, Trending Hub / Saved / the Studio's Trending tab): no Copy button, no `c` key (Side by side keeps
  `c` on our own media), no Copy sheet (`sheet` state, its Escape branch and the dimmed stage gone). "Download original"
  is the solid button again (it went outline next to Copy).
- `PhoneLightbox.tsx`: the bar's Copy button is replaced by "Do manually in the Studio" (`DoManuallyPhone … bar`), so the
  phone keeps one way out in the same spot; the details sheet no longer repeats that link.
- `TrendingMaking.tsx`: `useMaking` keeps the making part (For, Done, Added by, the "Do manually" target) and hands out
  `reelId` instead of a `CopyReel` + price; `CopyButton` and `MakingSheet` are gone. No price is asked any more when a
  reel opens (that was a dry POST per reel opened).
- `CopySheet.tsx` deleted; `useCopyData.ts` loses the sheet's workflow menu, key balance, price and Queue helpers;
  `CS_COPY` loses the Copy button's words and keys.

## Not changed (follow-up, flagged)
- The server routes `POST /api/trending/copy-run` (the Queue) and `POST /api/trending/copy-run/price` stay as they were;
  they now have no caller in the app. `GET /api/trending/copy-run/context` is still read (the making part). The pure
  sheet maths in `copyModel.ts` that only the routes use stay with them. Removing the routes is a separate slice
  (done: CR2, `docs/changes/2026-12-13-copy-routes-removed-cr2.md`).
- Recreate (its own sheet, `copySheet.css`'s `rc-*` look) and the Select bar's "Open in the Studio" are untouched.

## Goldens repinned
trending-copy (A, M, N, S, DM, SV, R10, P5: the sheet's checks become "it is gone" checks) · feed-light (Do manually
links 3/3; TrendingMaking no longer reads a display still) · warm-routes (D: no price POST on open, context yes, no
Queue) · slots-lightbox (F: the reset no longer clears a sheet) · character-swap (K: `first.place?.many && !framed`,
red on main since PR 364 / HR1).

## Gates
`tsc` 0 · lint 0 errors · see the PR for the golden counts. No logged-in walk (the walk account's password is stale).
