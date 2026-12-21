# LS1 · Trending follows Trend Hub's §8 changes — 2026-12-20

**Asked:** the Lab's Trending is a read-only mirror of the CRM Trend Hub (the single source of truth). Follow the CRM's
branch `agency/lab-sync` (f55406aa) as the contract `handoffs/ascensus-lab-mirror.md` §8 lists it.

## What changed

1. **All content inside an account type** — Account types › open a type › View **🎞 All content** →
   `/trending?view=content&country=<cc>&account_type=<id>` (CRM feed `?type=<id>`, within the type's market). The global
   All content gets an **Account type ▾** filter. `feed.ts` (`FeedQuery.type`, `crmFeedSearch`, `selectProfiles`),
   `trendingModel.ts` (`ContentFilters.accountType`, `typeIdParam`, `contentSearch` / `contentFeedSearch`), `TrendingPage`
   (crumb, `openTypeContent`), `TrendingAccountTypes` (the View switch), `TrendingContent` + `TrendingFilter` (`TypeDrop`).
2. **Done removed** — tabs, marks, Done / Retire, the Details Status row; every done write to the CRM is gone
   (`/api/trending/mark`, `markDone.ts` deleted; `setStatus` / `setModelsDone` / `markTrend` / `markReel` removed;
   allow-list without done / undone / doneModel). Incoming `status` / `models_done` kept in the types; no column dropped.
3. **`detectModels`** out of the hub-call allow-list; the account-type order is ONE order for every market.
4. **AI-sorted members** — `via` / `pending` read from the existing jsonb (`readFiling`); pending → violet ✨ AI chip.
   **No migration.**
5. **Posted window removed** from Trending, a library and All content.
6. **Nothing public** — the CRM's muted line on a ready, active followed profile with 0 reels and 0 posts.
7. **`models_by`** (and `state`) carried on profiles; `models_by` not displayed (no obvious spot).

## Gates

`tsc` 0 · `wan:golden` 7/7 · eslint (changed files:
no errors; 3 old warnings in trending-copy-golden) · goldens: `trending:ui-golden` 359/359, `trending:view-golden`
2435/2435, `trending:store-golden` 264/264, `trending:profiles-golden` 28/28, `trending:mirror-golden` 107/107,
`trending:meta-hold-golden` 68/68, `trending:library-viral-golden`, `hub:golden` 126/126, `hardening:golden` 128/128;
`trending:feed-golden` (1 old failure, TH-AC2 unsorted list — same on main), `trending:copy-golden` (3 old failures,
DM « /studio/wan » — same on main), `team:golden` (3 old failures — same on main) · `npm run build` clean.

Not done: a logged-in walk of the pages (no dev server in this task); the parity scripts (they read production).
