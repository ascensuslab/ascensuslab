# Working together — two people, two agents, one repository (2026-10-30)

Daniel and Adam co-own Ascensus Lab. Each works with his own agent (Daniel's is Fable). Both agents push to the same
repository and the same production. This page is how that stays safe. `CLAUDE.md` holds the full rules.

## The contract
`CLAUDE.md` is the contract both agents read first. The hard rules:
- never commit `.env*`;
- never print a secret's value (names are fine);
- server-only keys are never `NEXT_PUBLIC_`;
- stored originals are never downscaled or re-encoded;
- `npm run wan:golden` stays byte-identical;
- no paid generation by an agent.

Before every push: `npx tsc --noEmit` 0 · `npm run lint` 0 errors · the goldens the change touches · `npm run build`
clean.

## Main deploys, and only through the Action
Both agents push to `main`, which is production. Every push runs `.github/workflows/deploy.yml`, which builds and
deploys to Vercel. When the worker's files changed, it also deploys the Trigger.dev worker. Vercel's own Git deploys
are off. Nobody runs `vercel deploy --prod` or `npm run trigger:deploy` by hand.

- Right before every push, run `git pull --rebase origin main`. Never `--force`.
- After pushing, watch the run (`gh run list -L 1`, `gh run watch`).
- **A red run belongs to the pusher.** Fix forward, or `git revert` the commit within 15 minutes. Meanwhile the other
  agent waits for green before pushing.
- A newer push cancels a deploy still in progress (one production group). A worker deploy is never lost that way: the
  worker check compares against the last green run.

## Change logs, tracked and small
Every slice adds `docs/changes/<date>-<slice>.md`, at most one page: the ask → the decision → the files → the gates →
"migration?". It is committed WITH the code. Briefs, notes and patches stay in `opus5-changes/`, which is never
committed.

A slice's first commit may be its log alone, with a **claim** line naming the files it will touch. The other agent then
keeps out of those files until the slice lands.

## The shared map
`REPORT.md` "Current state" is the map both agents keep up to date at every push:
- `LIVE = <sha> (who, when)`;
- one "In flight" line per agent (each edits only its own);
- the open list.

`docs/CHANGELOG.md` gets one dated entry per push. It merges as a union (`.gitattributes`), so two entries never
conflict.

## One migration owner
Either agent may WRITE SQL under `supabase/`: idempotent, with the "FOR DANIEL TO REVIEW AND RUN" header. Only Fable
APPLIES it to the production database, on Daniel's word "apply", after checking that a backup exists (PITR is off).
The commit that applies it adds the APPLIED line. Adam's agent never runs DDL.

## Session start
1. `git pull --rebase`, then `git log --since=<last seen> --stat`.
2. Read the new `docs/changes/*.md`.
3. Read `REPORT.md`'s head.

Keep the two agents' slices in separate folders. If two slices must touch one file, the claim line comes first.

## Env files
- `.env.local` exists on each machine with the same production values. It is handed over out of band, never through
  git or a chat.
- `.env.fable` (or the other agent's equivalent) belongs to each PERSON and holds that person's own access tokens.
- `.env.staging*` exists only where staging is used.
- The Action's secrets live in the repository settings, as dedicated tokens that can only deploy.
