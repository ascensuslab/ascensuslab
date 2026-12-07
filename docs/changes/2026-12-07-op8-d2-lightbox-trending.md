# OP8 · D2 — the Lightbox loads Trending's making parts only on Trending (2026-12-07, overnight)

**What changed:** `Lightbox.tsx` and `PhoneLightbox.tsx` no longer import Trending's making parts (the Copy sheet,
`useMaking` and its reel context / price / characters reads, the For row, Do manually, `clearInputs`). Those come in a
kit (`lightbox/trendKit.ts`, type-only) that `lightbox/LightboxTrending.tsx` builds — it calls `useMaking` and renders
the same Lightbox (`LightboxView`) with the kit. `Lightbox` (the default export every page uses, same props) renders
`LightboxView` directly for every variant but "trending", and `LightboxTrending` through `React.lazy` for Trending, with
the plain view as the Suspense fallback (a Trending Lightbox is mounted with the page, so the parts load at page load,
before any click). Every place the parts are drawn is unchanged; while the kit is missing they are left out and the
item's own rows show.

**Measured (local production build, admin, cold load, script bytes on the wire):** All generations 475 → 468 kB
(26 → 25 files); Saved 474 → 475 kB (Saved imports `useCopyData` itself, `components/saved/**`, C's tonight);
Trending 447 → 449 kB (+1 lazy file). The Feed's Lightbox no longer reads the characters list for a For row it never
shows. Smaller than the audit's estimate: most of the "≈ 200 kB raw" is `studioView.ts` / `copyModel.ts`, which every
media page loads through `fromRow.ts` (`studioOf`, Open in Studio) — not through the Lightbox. That is D5's.

**Checked:** the Trending Lightbox at 1440 and 390 shows For, Done, Retire, "Copy this reel…", "Do manually in the
Studio", Save to… as before; the Feed's Lightbox shows Info in full. Goldens that read the two files: identical failing
lines to main after one repin (trending-copy-golden DM: the rows' order now pinned on `<kit.Copy` / `<kit.ManualRow` /
`<kit.ManualPhone`). media-ui-golden (g) renders the Trending Lightbox on the server: the fallback shows the item's own
rows (Platform, Region, Views…), as before. tsc 0, lint 0 errors, build clean.
