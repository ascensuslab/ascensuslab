# 2026-12-08 · OP12 follow-up · The Lightbox stops asking for what nobody uses

From the helper's live walk of PR 259 (`/mnt/project-files/audit-1207/wave3/walks/results-258-259.md`, items e and 2a).

- **No link prefetch.** Each step rendered the Details panel's links — Open in Studio, Open in Carousel (its query holds
  the storage url), Open workflow — and Next prefetched each: 17 server requests in ten fast desktop steps, none used.
  `prefetch={false}` on those five `<Link>`s (Lightbox, PhoneLightbox, OpenCarousel). A click still navigates as before.
- **A video neighbour's still loaded ahead.** A step from a picture to a video drew a blank stage for 100–130 ms until
  the first frame: the preload asked nothing for a video. It now asks for the still the video stage shows first
  (`item.poster`, else `posterUrlOf(url)`: the same expression as the Player's `poster`).
- Not changed: the neighbour preload keeps holding any neighbour's original already loaded on this page. The second
  downloads seen two steps back were the test's own (Playwright turns the HTTP cache off while it intercepts requests);
  a normal profile serves them from the disk cache, 0 bytes.

**Files**: `src/components/lightbox/Lightbox.tsx`, `PhoneLightbox.tsx`, `OpenCarousel.tsx`; goldens `feed-light` (+2),
`raw-done` (1 repin: a video neighbour's still is derived from its url). **Migration?** None. **Cost?** None.
