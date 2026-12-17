# US1 · search usernames in Profiles — the Trending Hub and the Studio's Trending (2026-12-17)

**The ask.** Bartolic, 10:50Z: "we can already search usernames by using the search method but we cant do thta in
studio we should be able to search in trendinghub-studio the usernames".

**What was there.** The strip's Search palette (⌘K, `lib/search/server.ts matchTrending`) finds the agency's followed
profiles by @handle or name and opens `/trending?profile=…` — the Trending Hub page, never the Studio's right side.
Inside the Hub only Account types had a search (`TypeSearch`, a type's name or one of its accounts' @handle); Profiles
had filters only.

**The decision.** Profiles gets the same search box, the palette's rule (`profileMatchesSearch`: the @handle with a
leading @ ignored, or the name, case aside; a lone "@" = nothing typed yet). It is one change in the Hub, so the page
and the Studio's Trending (the Hub embedded, ST1 — its query is the host's, kept with the Studio's view) both have it.
Enter opens the first card the search leaves (the palette's ↵). The search lives in the query as `q=` (only on
Profiles, only when typed), so a library's crumb comes back to the search as left. Cards loaded but none left = the
Hub's « Nothing matches ».

**Files.** `components/trending/trendingModel.ts` (`ProfFilters.q`, `readTrUrl`, `profSearch`, `profileMatchesSearch`
inside `profilePasses`, `filterBadge` counts it), `TrendingPage.tsx` (the draft as typed, the row's and the phone
sheet's box, Enter, the empty state), `TrendingAccountTypes.tsx` (`TypeSearch` `onEnter`). Golden
`scripts/trending-ui-golden.mts` US1 (2 checks).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · trending:ui-golden 354/354 · trending:view-golden 2435/2435 ·
trending:feed-golden · trending:profiles-golden 28/28 · build.

**Migration?** None.
