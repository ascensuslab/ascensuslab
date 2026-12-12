# 2026-12-12 · OP9 (ii) · The app's shell reads in one database call (shell_seed)

**What.** Every page load of the app reads, before its first byte, in two steps of REST requests (src/lib/shell/shellSeed.ts):
- step 1: the profile (the name, the kill switch, the account the person acts for);
- step 2, together: the account's key states, the ambient still, the team seed, the RV gate and the agency seat.

A new read-only SQL function, `public.shell_seed(p_person, p_agency)` (supabase/2026-12-12-op9-shell-seed.sql), answers
the ROWS of all of them in one call: the same columns, filters, order and limits as each REST read. The shaping stays in
TypeScript, in pure functions that both ways now share:
- `profileOfRow` and `ambientOfRows` (shellSeed.ts);
- `keyStatesOfRows` (providerKeyStore.ts);
- `teamSeedOf` / `teamSeedOfRows` with `seatsOfRows` and `namesOfRows` (teamStore.ts);
- `agencySeatOf` (ownerGate.ts). The seat row from the call is kept with `keepSeat`, as readSeat keeps its own answer,
  so `rvAllowedFor` and `agencyOwnerSeat` are called unchanged and read nothing more.

The layout asks `readShellOne(userId)` first. If it answers, the profile and the rest come from its rows. If not, it is
`readShellProfile`, then `readShellRest`, as before. The kill switch stays before the first byte either way.

**The fallback** (pinned): `readShellOne` gives null, and the layout reads as before, when:
- the function is missing (PGRST202 or 42883: before the apply). It is then not asked again for 60 s per server
  instance, so before the apply a page pays the failed call at most once a minute per instance;
- the call errors (asked again on the next page);
- the answer has another shape;
- there is no answer in 3 s (SHELL_READ_MS). The reads then run, each bounded as before.

Each kind is logged once per process. Checked on prod before the apply: POST /rest/v1/rpc/shell_seed answers 404 PGRST202.

**The SQL** (the shape the audit asked for):
- the FOR DANIEL TO REVIEW AND RUN header;
- CREATE OR REPLACE, LANGUAGE sql, STABLE, SECURITY INVOKER, `SET search_path = public, pg_temp`;
- EXECUTE revoked from public, anon and authenticated, and granted to service_role only;
- no write of any kind, and never `key_ciphertext`.

Two fixes against the draft in wave3/shell-fn/: the names rows carry `member_user_id` (namesOfRows needs it), and the
ambient rows are `{image_urls}` objects, not bare arrays. Both were caught by the parity work.

**Why.** Each of these reads takes 0.1–0.2 ms in the database; the whole statement takes 0.7 ms + 3.3 ms planning
(wave3/shell-fn/explain-1212.txt). The cost is the round trips: one call instead of two steps, about 25–60 ms per page load.

**One difference, on purpose.** The agency seat is read fresh on every layout render (it came in the same call). Before,
it was kept up to a minute per server instance (wave 4 A13). A removed owner seat now counts on the next page.

**Pins.**
- `shell-seed-one` (new, 54): a fake PostgREST answers both ways from the same tables: the REST reads by their real
  filters, and rpc/shell_seed by a JS copy of the SQL, whose clauses are pinned against the file. Thirteen people, each
  of them equal both ways, with exactly one request instead of six or more:
  - an owner on their own, with keys of three providers plus an unknown one, a deleted key, and the still found past a
    failed row, a row with no URLs, another host's picture and a 3D file;
  - a manager in a team, the team account itself, a person on their own account with a seat on another team (the names
    read), and a seat on a team with no self row;
  - an owner seat on the agency, a removed one, a client login with an owner seat, and the agency account itself;
  - a deactivated account, a person with no profile row, no usable output in the ten newest rows, and a listed email on
    the client domain.

  The fallback cases, the back-off and the layout's order are pinned too. 18 planted faults, all red.
- `studio-open` 79: the audit's two pins on #359, both now red when planted:
  - run ids with a comma or a parenthesis are quoted in the or() list exactly as postgrest-js's in() quotes them;
  - a failing generations read throws, on both paths.
- `shell-seed` 13: the layout's order repinned (the one call, else the profile read).

**Prod parity, read-only** (`npx tsx scripts/shell-seed-parity.mts`, Management API, read_only). The 12 people with a
session were checked, with the function's BODY run inline because it is not applied yet. The script compares it with
today's reads, written as PostgREST runs them, and step by step:
- row parts equal: 84/84;
- shaped values equal: 60/60;
- coverage: 7 in a team, 8 with keys, 9 with a still, 4 with the agency seat.

After the apply, the same script calls the function, and checks that its body equals the file's.

**Order after the clear** (the audit's): merge, so the code runs on the fallback; confirm the daily backup; apply; run the
parity script on prod; then the www Server-Timing.
