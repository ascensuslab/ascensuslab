# One entry per account type in the Account type lists (2026-12-21)

**Report (Adam):** with Region = All, the Trending Hub's Account type list showed the same type many times (« big ass » ×5).

**Cause:** the CRM keeps one account type record per market, each with its own id and the same name; the Lab listed by id.

**Decision:** one row per name (trimmed, case aside), standing for every market's id; picking it filters across every
market, Region / Country then narrows. The URL keeps one id (the smallest of the choice); any market's id, old links
included, resolves to the choice. An id no loaded choice has behaves as before.
- Account types view: still one block per market; its Account type ▾ shows the picked type's block in every market.
- A profile's tag still opens its one block: the link now carries the type's market (`country=`).
- All content sends the one id to the CRM, whose `/api/v1/profiles/feed?type=` now matches the type in every market (same
  group or name). Until that CRM change is live, All content keeps the picked id's market only.

**Files:** `lib/trending/typeChoices.ts` (new), `lib/trending/feed.ts` (the mock), `trendingModel.ts`, `TrendingPage.tsx`,
`TrendingContent.tsx`, `TrendingFilter.tsx`, `docs/TRENDING.md`, the ui + feed goldens.

**Gates:** tsc, eslint, build; goldens ui, store, mirror, hub green; feed: its one earlier failure (TH-AC2), none added.
No logged-in walk. **Migration?** No.
