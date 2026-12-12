# Wave 4 · A13 — the agency owner seat is kept a minute per person; the agency account can come from the env (2026-12-12)

**Found by:** the audit thread's read of e4e56fa..bcf60b2, finding 13 (LIKELY), reproduced here.
**Brief:** `/mnt/project-files/audit-1207/wave4-1212/brief.md` part A.13.

**What was true (RV-OWN, PR 307).** The (app) layout asks `rvAllowedFor` on every page. For anyone not on
RV_PREVIEW_EMAILS and not a client login, that is one `account_members` read per page load (`agencyOwner`), so one more
database read on every page of every agency login. The agency's team account id was a constant, so on staging (its own
team account) nobody could pass.

**Fix (`src/lib/voice/ownerGate.ts`).**
- `agencyOwner` keeps each person's answer for 60 s on the server instance (at most 500 people, then the map starts over).
  A page after a page reads nothing. An unreadable seat is still off (fails closed) and is never kept, so the next page
  reads again.
- `agencyOwner(id, { fresh: true })` reads now. The models sync's POST uses it, so a removed seat stops a sync at once.
  The Playground's button and the RV gate use the kept answer: a seat change shows within a minute.
- With VA1 (PR 334, "View as a manager") on main: `agencyOwner` still answers off while the owner views as a manager;
  `agencyOwnerSeat` (React `cache`, one look per render) and the fresh path both go through one `readSeat`, so the
  kept answer serves both the RV gate and the mode's switch.
- `agencyAccountId()`: env `AGENCY_TEAM_ACCOUNT_ID` when it is a uuid, else the production account (`gate.ts`).
  No env value is set by this change, so production behaves as before.

**Pin (red on main: 4).** New `scripts/owner-gate-golden.mts` (offline: Supabase REST is a fake fetch). Three pages for
one person = one read; a kept yes without a read; `fresh` reads every time; with `AGENCY_TEAM_ACCOUNT_ID` set, that
account passes. Controls: an unreadable seat is off and not kept; a malformed env value is ignored.
`models-golden` G repinned (the POST passes `{ fresh: true }`; the gate reads `agencyAccountId()`).

**Migration?** None.
