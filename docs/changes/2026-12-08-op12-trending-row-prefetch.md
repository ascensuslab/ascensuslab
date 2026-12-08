# 2026-12-08 · OP12 follow-up · Trending's "Do manually" row in the Lightbox is not prefetched

From the helper's live walk after PR 275 (www, 1440, logged in, 05:2xZ): All generations 51 steps, 0 RSC prefetches and
0 poster 404s (120 poster requests); Trending 11 reels, 0 poster 404s, but 22 prefetches: on every step, 2
`Next-Router-Prefetch` requests for `/studio?engine=character-swap&reels=<reel>&for=<character>`. That address is the
Lightbox's "Do manually in the Studio" row, which lives in `src/components/trending/copy/DoManually.tsx` and so was not
among the five links PR 275 changed.

- `prefetch={false}` on both of its `<Link>`s (the desktop rail row, the phone sheet row). A click navigates as before.
- Not changed: the Saved row's "Open" and the editor's done note: each shows only after an action, not on every step.

**Files**: `src/components/trending/copy/DoManually.tsx`; golden `feed-light` (+1, 24/24). `trending-copy` 94/97 and
`character-swap` 283/285 are the same failures as on main. **Migration?** None. **Cost?** None.
