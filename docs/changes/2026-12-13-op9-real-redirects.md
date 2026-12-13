# 2026-12-13 · OP9 (v) · The addresses that only send you on answer a real 307

**What.** Three addresses only send the person somewhere else:
- `/?reuse=<id>`: the old Reuse bookmark, to a model run's Playground page (the bare `/` already answers a 307 from
  next.config's redirects since OP8, before any of this);
- `/runs/<id>`: the old run address, to its History page;
- `/o/<labId>`: the Content Tracker card's "Open in Ascensus Lab", to the page that shows the output.

They were pages under (app)/loading.tsx's boundary. Each answered 200 with the whole shell, and the move came in the
stream (NEXT_REDIRECT plus a meta refresh), so the browser loaded a second full document. On www the address moved on
only 0.7–2 s after the open (wave3/walks/results-354.md). `/?reuse=` made three documents: `/`, then /playground?run=,
then the model's page.

Now each answers a real 307 from a route handler, before any page byte:
- `src/app/(app)/route.ts` (was page.tsx): `/?reuse=<id>` → the model's page at once (one answer, not three documents);
  what the config's rule leaves to it with no usable `reuse` (a malformed or repeated one) → home, as before;
- `src/app/(app)/runs/[id]/route.ts` (was page.tsx);
- `src/app/(app)/o/[labId]/go/route.ts`: the middleware rewrites `/o/<labId>`'s open mode there, so the address stays.
  The page keeps `?ne=1` (CT10's Apply Native Export) and the not-found. An unknown or foreign id is sent back to
  `/o/<labId>?missing=1`, which answers the standard not-found at once, with no read. The rewrite skips that flag, so it
  never loops (`src/lib/redirectRoutes.ts`).

**Where they send the person: the same functions as before, moved, not changed.**
- `src/lib/ctExport/openTarget.ts`: the /o page's reads (`pathOf` → `openTargetOf`, with the client handed in).
- `src/lib/models/playgroundRunTarget.ts`: the Playground page's `?run=` move. The page and the `/?reuse=` route both ask
  it.
- `resolveRunPathWith(sb, …)` (resolveRun.ts): resolveRunPath with the client handed in; resolveRunPath calls it.
- `src/lib/redirectTargets.ts`: `reuseIdOf`, `reuseTargetOf` and `runTargetOf`, the two deleted pages' own code.

Every read is the cookie-bound client's (RLS: the acting account's own rows), as before. So a redirect never names
another account's id: another account's id answers like an unknown one.

**The gate** (`src/lib/redirectGate.ts`). A route handler runs no (app) layout, so each route asks the API routes' own
gate, `apiRoute.requireActiveUser` (the lock check, remembered 10 s per instance). It runs beside the target's reads, in
one round trip, and the target is used only when the gate lets the person on:
- no session → /login (the middleware has already sent such a person there);
- a locked account → /login?error=deactivated;
- any other refusal (no profile, the check failed) → /history, with nothing of the target in the answer;
- `/` with no `reuse` reads nothing and names nothing: home, and the home page's layout checks as before.

The answer is `307` with a relative `Location` (as the config's redirects answer: the browser resolves it against the
address it asked for, whatever host the server sees; only a site path goes out, never `//…`), and
`Cache-Control: private, no-store`. The routes only read: GET only, with no write anywhere in them.

**The middleware** gains one branch, after HA1 and before the timing header. For `/o/<labId>` in the open mode, the
response becomes `NextResponse.rewrite(…/go, { request })`. The request goes on with its headers and the refreshed
session's cookies, and the cookies the refresh set ride on the answer. Nothing else changes.

**One difference, on purpose.** `/runs/<a segment that does not decode>` (a broken `%` escape) used to throw: an error
page. Now it goes to History.

**Pins.**
- `redirect-routes` (new, 23):
  - (a) the parity matrix. For every input today's pages handled, the new answer ends where today's chain ends. "Today"
    is the deleted pages' own code at c3f8a56, copied into the golden. A fake PostgREST answers both ways from the same
    rows, as RLS shows them to the person. The inputs:
    - `/`: none, a model run (any case, with spaces), a gone model, a non-model run row, a workflow's row, another
      account's, unknown, malformed, repeated (12);
    - `/runs`: a run, any case, a batch item, a batch, short ids, another account's, unknown, malformed, percent-encoded
      (13);
    - `/o`: each kind of output, `%3A` in any case, another account's, unknown, bad, archived, a file index past the
      row's (16).

    No answer names another account's id.
  - (b) the gate through `setSessionDeps`, with no session, locked, no profile, not checkable and active, for each route.
  - (c) every request, both ways and the gate's, is a GET.
  - (d) the rewrite rule against `openModeOf`, and that `?missing` is never rewritten.
  - (e) the wiring: the route files export GET only and make the calls pinned; the page's flag comes before any read;
    the middleware's branch sits after HA1.

  24 planted faults: 24 red.
- `mw-hops` 23: the real middleware. `/o/<labId>` is rewritten to `/go`, with the query kept and the timing header on it.
  `?ne=1`, `?missing=1` and `/go` itself go on unchanged. A signed-out request gets /login first.
- `models-page` 312: the Playground's `?run=` pin is read from the moved module.

**To measure** (the helper, on www, before and after): for each of `/runs/<id>`, `/o/<labId>` and `/?reuse=<id>`, the
time until the address moves on, and the document count.
