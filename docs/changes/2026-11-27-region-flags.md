# 2026-11-27 · RF1 · Country flags on Trending

**Ask.** Bartolic (from Adam's chat): "add flags here" — the flag beside every country code and name on Trending, like
"US 🇺🇸", for quick visibility.

**What changed.**
- `trendingModel.ts`: `regionFlag(code)` (two letters → the regional-indicator emoji; "UK" → GB's flag; anything else
  → "") and `regionTag(code)` ("US 🇺🇸").
- The Region / Country segmented controls (Trending Hub, Profiles, Account types; desktop row and phone sheet): a
  `flag` on `SegOpt`, drawn after the code. On the phone sheet a flagged segment stacks the flag over the code (48 px
  tall) so eight countries fit the width.
- Account types, Country = All: the heading reads "United States 🇺🇸 36".
- The region code on reel tiles, the Profiles card, the grid meta and the lightbox's Region row carry the flag.

**Data unchanged**: codes stay codes in the URL, the filters and the store; the flag is render-only.
**Goldens**: `trending:ui-golden` 277/277 — five checks repinned to the flagged strings ((c) marks, (d) Region row,
(h) card region, (k) marks in Select, (l) headings).
**Note**: Windows shows flag emoji as letters (no flag glyphs in its emoji font); Mac and phones show flags.
