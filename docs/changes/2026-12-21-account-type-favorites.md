# Favorite account types first (2026-12-21)

**Ask (Adam):** everywhere, the account types he picked as favorites come first, marked as favorites; then all the others
in alphabetical order. The favorites are managed in the CRM; the Lab mirrors them, read-only.

**Contract:** each account type of the CRM (`/api/v1/account-types`, the `account_type.*` webhooks) gains
`favorite: boolean`; `position` stays the one order shared by every market. Absent (the CRM before it) = false: every list
is then alphabetical, with no star.

**Decision**
- One order, `compareTypes` (`lib/trending/typeChoices.ts`): favorites by `position`, then the others by name (case aside);
  ties fall to the name, then the id. A merged choice is a favorite when any market's record is.
- No column, no migration: the row is already stored whole in `raw`; it is read back as `favorite:raw->favorite`.
- A profile's `account_types` ref carries `favorite` + `position` only when the type is one. Stored source: from the types
  it already joins. Live agency source: `/api/v1/account-types` asked beside `/profiles`, held 10 minutes, waited for 1 s
  at most.
- Applied to: Account type ▾ (Profiles, All content, Account types), the phone's chips, the Account types view (within each
  country), the tags on a profile card and in a library's crumb. A small ★ marks them; the menu has a « Favorites » heading
  and a line under them; the hover says what it means.
- Changed on the way: the types that are not favorites no longer follow the CRM's `position` in the Account types view.

**Files:** `lib/trending/` typeChoices, accountTypes, types, agency, mock; `components/trending/` FavStar (new),
TrendingFilter, TrendingPage, TrendingContent, TrendingAccountTypes, TrendingProfiles, trendingModel, trending.css;
`components/ui/starPath.ts` (the Playground's star path, moved so Trending does not load the catalogue);
`docs/TRENDING.md`; the ui, store and mirror goldens (repins: the orders above, `favorite: false` on a read type).

**Gates:** tsc, eslint and build green; ui 376/376, store 286/286, mirror 115/115, view and profiles goldens green.
`trending:feed-golden` has its one known red (TH-AC2), there before this change. Walked signed in, on a local build reading
a local CRM with the contract: the Profiles menu and tags, the Account types view. Not walked: the phone sheet. **Migration?** No.
