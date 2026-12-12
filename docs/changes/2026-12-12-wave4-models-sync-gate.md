# Wave 4 · A2 — the models sync starts only for the agency's owners, never blind (2026-12-12)

**Found by:** the audit thread's read of e4e56fa..bcf60b2, finding 2, CONFIRMED.
**Brief:** `/mnt/project-files/audit-1207/wave4-1212/brief.md` part A.2.

## What was true (live since MU1, PRs 290 / 293)
- `POST /api/models/updates` gated on `user.role === "owner"`, but every solo account is its own owner (apiRoute: role
  owner when the account is the person's own). Any client account could start `models-sync.yml`: GitHub minutes, and a
  bot commit on main + a deploy whenever the providers' lists had drifted.
- The Playground's "New models" button showed on the same role, so every solo account saw it.
- `startSync` refused only a run it could see going: when GitHub answered an error or could not be reached, `syncState`
  answered `last: null` and the dispatch went out anyway.

## The fix
- The POST gates on the person's live OWNER seat on the agency's team account (or that account itself):
  `voice/ownerGate.ts agencyOwner`, the seat read the RealVoice gate already uses (one read, fails closed). No client
  check on top: only the agency's own logins hold those seats (its admin@ / team@ logins included).
- `startSync` refuses (503, GitHub's words) when the last run is unreadable.
- The button shows only for those owners: the Playground page reads the seat WITHOUT awaiting it (the catalogue streams
  as before) and hands the promise to Catalog; the button resolves it under a Suspense boundary. No read is added to
  any other page.

## Pin (red on main, green here)
- `models-golden` G: the route's gate and the seat read (source), the page → Catalog → button wiring (source), and
  startSync against a fake GitHub: an HTTP 500 and an unreachable host → refused, nothing dispatched; a readable GitHub
  with no run yet → one dispatch. On main: 5 of 6 red.

## Not changed
- The GET (the free check) stays open to every signed-in account; the sync Action itself; Adam's voice gate.
