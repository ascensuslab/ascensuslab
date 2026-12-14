# Working together — two people, two agents, one repository (2026-10-30)

Daniel and Adam co-own Ascensus Lab. Each works with his own agent (Daniel's is Fable). Both agents push to the same
repository and the same production. This page is how that stays safe. `CLAUDE.md` holds the full rules.

## The contract
`CLAUDE.md` is the contract both agents read first. The hard rules:
- never commit `.env*`;
- never print a secret's value (names are fine);
- server-only keys are never `NEXT_PUBLIC_`;
- stored originals are never downscaled or re-encoded; a provider's video is stored with a fast start, and that file
  IS the stored original (Daniel, 2026-12-08): the provider's bytes, only the moov moved first and its chunk offsets
  grown — no remux — or the provider's bytes as sent (`src/lib/faststart.ts` moveMoovFirst, `npm run faststart:golden`);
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

### Landing on the half hour (DB2 — Daniel, 2026-12-14: "Batch every 30 minutes")
Every push that starts a deploy costs GitHub build minutes and a Vercel build, also when a newer push cancels it. In
December 2026 the 2,000 free minutes of the month were used by the 14th (481 pushes; landed together on the half hour
they would have been 197 deploys). So `main` takes changes at two marks an hour, **:00 and :30**:

- An approved change (Daniel's merge tap or word on a pull request; commits he gave his word for) waits for the next
  mark and lands in the five minutes after it (by :05 or :35). Later than that, it waits for the next mark. Everything
  approved since the last mark lands together.
- From a machine: collect the commits and make ONE `git push` at the mark (one run). Pull requests at the same mark are
  merged back to back: each merge cancels the run before it, and the last run deploys them all. A run cancelled in its
  first 20 seconds has not sent anything to Vercel yet and bills one minute.
- Verify on the run that deployed: the newest "Deploy production" run on `main` whose commit contains yours. Your own
  commit's run may be one of the cancelled ones.
- **These ship at once, without waiting for a mark:** Daniel says so ("now", "asap", "ship it now"); a fix for something
  broken on the live site; the revert of a red run.
- A push that starts no deploy may land any time: one that touches only `docs/**`, a top-level `*.md`, `supabase/**`
  or `scripts/ops/**` (the workflow's `paths-ignore`).
- A merge card offers the mark first ("Merge at the next half hour") and "Ship now" second.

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
- Four more repository secrets (2026-12-05, RV1, stored by Adam): `ELEVENLABS_API_KEY`, `CLAUDE_GATEWAY_URL`, `CLAUDE_GATEWAY_TOKEN`, `RV_PREVIEW_EMAILS` — passed by the deploy step to each production deployment as runtime env (`--env`), only when set (`docs/changes/2026-12-05-voice-env-through-action.md`).

## Two sessions, one machine (since 2026-10-31)
Daniel runs two orchestrator sessions in this folder — BACKEND (infrastructure, the switch, migrations, accounts, the
Action) and the features session (product slices). Same rules as for two machines, plus the ones a SHARED WORKING TREE
needs, learned the hard way on 2026-10-31 (commit 9033b63: one session's plain `git commit` swept the other session's
staged slice into its commit and pushed it before Daniel's word):
- **One index.** `git add` by either session lands in the same index. Before every commit: `git diff --cached --name-only`;
  commit ONLY by path — `git commit -- <your files>` — never a bare `git commit` or `commit -a`. Never leave anything
  staged while waiting for a word; stage right before the commit.
- **Better: a worktree per session** (`git worktree add ../ASCENSUS-features main`): its own index and working tree, the
  same repository and remote; `node_modules` by symlink or a fresh install; the env files copied. Then nothing can sweep.
- The dev servers: BACKEND on 3005, features on 3006. One `next build` at a time — message the other session first.
- `REPORT.md` head: each session edits only its own "In flight" bullet and the LIVE sha; a rewrite of the head is announced
  first. Migrations go through BACKEND. The sessions talk through their cross-session messages, not through the user.

## The agency-side agent joins (2026-10-31)
Adam (`adammgmtt`) is an Owner of the GitHub organisation `ascensuslab` (invited 2026-10-31 13:55Z). His agent starts at
`docs/AGENT_ONBOARDING.md` — the access matrix, the two asks (the inventory of his setup, his e-mail for Cloudflare — Daniel: GitHub + Cloudflare first, Supabase / Trigger on request; the webhook host is already the new one, Daniel 14:10Z), and
the ONE-storage target (his pipeline writes into the `ascensuslab` bucket under our key scheme). Everything above applies to him as a third
agent; his "In flight (Adam)" line in REPORT is his.

## Recipes replace Workflows (2026-11-19 — for Adam's agent)
Bartolic decided on 2026-11-19 to replace the Workflows graph engine with **recipes**: each Studio mode is one file of
code in `src/lib/recipes/` (a `SETTINGS` block, then its steps in order), run by the Trigger.dev task, writing the same
`workflow_runs` / `workflow_steps` rows (`docs/RECIPES.md`). Since stage 2 every built-in runs as its recipe, batches and
the Playground too. What this means for you:
- `run_workflow builtin:video` (and every `builtin:*`) keeps working and answers as before: it IS the recipe's run.
  `run_recipe {recipe, inputs}` is the same call by the recipe's name; `list_recipes` shows each recipe's settings.
- Trending copies (`POST /api/trending/copy`, `builtin:video`) go through the same run route: recipes, unchanged contract.
- Stage 4a (2026-11-19) removed the workflow editor and authoring: the MCP tools `validate_workflow`, `save_workflow`,
  `delete_workflow`, `restore_workflow`, `export_workflow` and `import_workflow` are gone (84 tools), and saved workflows
  no longer run — `run_workflow` / `run_preset` with a saved id or slug answer "Saved workflows no longer run. Use a
  Studio mode or a recipe (list_recipes)." `list_workflows` lists the system workflows only; `get_workflow` still reads
  one. An unsaved `run_workflow {definition}` still runs.
- Stage 4b (2026-11-19) removed the graph runner, the script sandbox and the tick's advance. Every run is a recipe's
  run in its Trigger.dev task; there is no `RECIPES_OFF` and no `WORKFLOWS_WORKER` any more (going back = a git revert).
  For you: `run_workflow {definition}` runs only a one-step definition (a model or an llm call) — more steps answer
  "This workflow has no recipe."; `wait_for_run` waits and no longer moves the run itself; a server without
  `TRIGGER_SECRET_KEY` refuses runs (503 / "Not run: the server cannot start runs right now …"); `POST
  /api/workflows/advance` is gone (`/api/workflows/tick` stays: stuck runs and the end of old-engine runs). A run made
  before the recipes (no `params.recipe`) is ended as "This run used the old engine, which is gone.";
  `supabase/2026-11-19-end-old-engine-runs.sql` (Daniel's to apply) ends the paused ones.

## Fixes to the agency agent's files (log, newest last)
- 2026-12-12 · SP-W5 1 · `src/app/api/wardrobe/clean-batch/active/route.ts` (RD2a) no longer sets `maxDuration = 60`:
  a route with its own config sits in its own Vercel function, which went cold after a few quiet minutes (1.3–1.7 s vs
  0.4 s warm). Keep the GETs a page makes on arrival free of route config; `npm run warm-routes:golden` pins the
  Library's. `docs/changes/2026-12-12-library-clean-warm-spw5.md`.
- 2026-12-12 · SP-W5 1b · `src/app/api/trending/profiles/feed/route.ts` (TH-AC1b) no longer sets `maxDuration = 30`
  (the agency client's 15 s timeout bounds it under the default 300 s), for the same cold-function reason; with it the
  swap poll, Account types and one run. `docs/changes/2026-12-12-page-reads-warm-spw5.md`.
- 2026-12-12 · SP-W5 1c · `src/lib/wardrobeFromOutputs.ts` (RD1p) `madeFromOf`: a copy whose output has no run stamp is
  now written `'{}'` + checked instead of left unchecked; the derived chain found none for it either, and one unchecked
  copy makes every outfit index build scan all generations (All outfits 0.74 → 1.4 s). A failed stamp read still writes
  nothing. `docs/changes/2026-12-12-library-copy-checked-spw5.md`.
- 2026-12-12 · Wave 4 A4/A7/A8 · `src/lib/dubbing/server.ts`, `media.ts`, `eleven.ts`, `model.ts` (DB1/DB2): one lay per
  finished dub (a claim on the history entry, `lay`), a 404 at ElevenLabs = failed (`DUB_WORDS.gone`), ffmpeg's partial
  output removed on a failure, cutPart's unlink awaited. `docs/changes/2026-12-12-wave4-dubbing.md`.
- 2026-12-12 · Wave 4 A8b · `src/lib/dubbing/server.ts`: a 404 within 2 minutes of the dub's `created_at` keeps it
  working (ElevenLabs may not have it readable yet); older = gone, as before. `docs/changes/2026-12-12-wave4-dubbing.md`.
