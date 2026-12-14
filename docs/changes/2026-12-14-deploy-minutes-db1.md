# DB1 · The deploy is one job (2026-12-14)

**Why.** Daniel's GitHub billing page on 2026-12-14: GitHub Free, $11.64 of the $12.00 of Actions time included for
December used (1,940 of 2,000 minutes), with 17 days left. At the limit, with no card and no budget, no job starts: a
merge lands on `main` and does not go live.

**Measured (December to the 14th, 497 runs; a sample of 120 runs' jobs).** GitHub bills each job rounded up to the minute.

| What | Wall time | Billed | Share of the minutes |
| --- | --- | --- | --- |
| Site job (Vercel) | 116 s (89 s waiting for Vercel's build, 16 s installing the CLI) | 2.3 min | 47% |
| Worker job (Trigger.dev), on 69% of deploys | 139 s (59 s `npm ci`, 67 s the deploy) | 2.8 min | 40% |
| Cancelled runs (138 of 476 pushes) | about 75 s | about 1.5 min | 10% |
| Models catalog sync (15 of 17 red) | about 130 s | 2 to 4 min | 3% |

A full deploy is 5.1 billed minutes (3.1 cents at $0.006 a minute), a site-only one 2.3. No workflow runs on pull
requests: checks cost nothing here. A cancelled run saves nothing on Vercel: the four cancelled runs of 14:45 to 15:44Z
each left a finished production build (their commits are in Vercel's deployment list, READY).

**The change.** `.github/workflows/deploy.yml` is one job: the site's deploy starts in the background (from a `git archive`
copy with no `.git`, as before no git metadata goes up), the worker's `npm ci` runs while Vercel builds, the job then
waits for the site's deploy and prints its log, and only after it succeeded deploys the worker. Same triggers, same
`cancel-in-progress`, same worker check, same secrets, same commands. A full deploy drops from two machines and 5.1 billed
minutes to one machine and about 3 to 4; a site-only deploy is unchanged. Expected: about a quarter fewer minutes.

**DB2 · Landing on the half hour (Daniel's card answer, 2026-12-14 16:21Z: "Batch every 30 minutes").** The larger lever
is fewer pushes to `main`: December's 481 pushes would have been 197 deploys if approved changes had landed together on
the half hour (124 on the hour). The rule is written in `docs/WORKING_TOGETHER.md` "Landing on the half hour" and in
`CLAUDE.md`'s hard rules: approved changes land at :00 and :30, together; his "now", a live fix and a revert ship at
once; pushes that start no deploy land any time. No code: it is how the agents and the threads time their merges.

**Checked.** YAML parses; every `run` block passes `bash -n`. Not run: a run of this workflow costs the minutes it is
meant to save and only starts from `main`; its first run is the merge of this change — watch it (site log step, then
the worker step when `src/lib` changed).
