# Account types view: each type once (2026-12-21)

**Report (Adam):** in Trending Hub › Account types with Country = All, every type was listed again in each market's section
(369 rows for 47 types). He wants each type once: All = the accounts of every market, US = the US ones, FR = the FR ones.

**Decision**
- One block per name (`typeChoicesOf`'s merge, the one the Account type ▾ lists use); no country sections any more.
- Country = All: the block holds every market's accounts (US, FR, then the others). An account listed in two markets is one
  card: an AI suggestion confirmed in one market shows as confirmed; still on the source page in one = not « removed ».
- Each account's card shows its market's flag after the @handle (the flag alone; both when it is listed in two markets).
- A country: that market's accounts, counts and models alone.
- The search and the model filter read the whole merged type. The header counts types by name.
- A block's « All content » opens every market's reels, or the chosen country's.
- On the phone a favorite's ★ stays beside the name (it had dropped to the line of the counts).
- Open / closed is kept per type, so it survives a change of Country; links with any market's id still work.

**Files:** `components/trending/` trendingModel (`mergeTypes`, `typeBlocksOf`; `typeSectionsOf` gone), TrendingAccountTypes,
TrendingPage, trending.css; `docs/TRENDING.md`; the ui golden (repins: the sections' checks). **Migration?** No.
