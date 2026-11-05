# 2026-11-05 · OF1 — the own-file rule learns an account's FORMER owner ids (content moved between accounts)

**The bug (production, 17:2xZ, Daniel's runs inside the team).** The SQL moves of team-2026-11/04 (daniel → admin, 11-04) and 08 + 09
(admin → the team, 11-05) changed the rows' `user_id` and nothing else: files never move (originals are sacred), so the team's
pictures and videos still sit at `characters/<admin id>/…`, `wardrobe/<admin id>/…`, `uploads/<admin id>/…`, `generations/<admin id>/…`
(some under daniel's id). Every ownership-by-path check compared the key's id with the account running the request — the team — so the
character node refused "misc: reference 1 must be one of your own files on our storage…", the llm node "Part 5 must be one of your own
files…", and Prepare / a run's measure / Upscale / the Playground / carousels / the posters refused every moved file.

**The rule.** A file is the account's when its key root is uploads · generations · characters · wardrobe and its second segment is the
account's own id OR an id of its **owner-id set**: the account + the rows of `public.account_file_owners (account_id, owner_id, note)`
(`supabase/phase-cb-account-file-owners.sql`, FOR DANIEL TO REVIEW AND RUN; seeded: the team ← admin, the team ← daniel). An ALLOWLIST,
not "every seat" (a seat's personal files never become the team's; a person on two teams carries nothing across). `trending/` and
`trends/` stay everyone's. One rule carries it — `storagePath.isOwnStorageFile(url, owner: string | readonly string[])` — and its
pass-throughs (`upscaleStart.ownStoragePathError`, `wanJobBuild.isUserFile`, `trimServer`'s url check, the routes' prefix checks with
`.some`, posterServer's owner rule); an empty set refuses everything. NEW keys keep the account's id; the one write a former id still
gets is a video's poster, put next to the video.

**The reads** (`src/lib/storageOwners.ts`: `ownerIdsOf` = ONE read by account_id; the table missing → the account alone; any other
error → `OwnerIdsUnread`, fails closed): the session gate — `user.ownerIds`, remembered with the identity for 10 s, unread → 503
"Could not read the account's files rule — try again."; the MCP — the token check → `ctx.ownerIds`, unread → 503; the engine —
`RunnerDeps.ownerIds`, at most once per advance call just before the first claim (never per step, never at a settle) → `NodeCtx.ownerIds`,
unread → the step stays pending, the run is due again in 30 s, never failed; a carousel retry from the settle and a bulk carousel submit
read it themselves once. Every READ site passes the set: Prepare (body + trim), the trim route, the measure / llm / character / model
nodes, the Playground's run + estimate, Upscale, carousels (start, retry, batch create + submit), the Library POST, a character's avatar
and assets, the poster route + the presign's posterFor, the MCP's act / read / prompt / manage / models / carousel / workflows tools.

**The deploy window.** `.github/workflows/deploy.yml` now redeploys the worker on ANY `src/lib/` change (the hand-kept list missed most
of what the worker bundles). The worker job runs after Vercel's: a run made in those minutes is advanced by the OLD worker (the old
words), and a task already sleeping stays old until a fresh wake. Daniel tests after BOTH jobs are green, with a fresh Prepare / Run.

**Migration.** `supabase/phase-cb-account-file-owners.sql` + `-rollback.sql` (Fable applies on Daniel's "apply"; until then the code
answers exactly as before). Not seeded: daniel's personal account ← the deleted July gmail login (its id is in no file — Fable reads it
and adds the row; the query is in the file). A future move of content adds its row in the same SQL file (docs/TEAM.md).

**Gates.** tsc 0 · lint 0 errors · wan 7/7 · hardening 127 (was 121) · team 245 (230) · mcp 132 (127) · upscale 113 (109) · poster 101
(98) · workflows 336 (333) · workflows:nodes 287 (282) · workflows:runner 156 (150) · workflows:routes 302 (301) · models 165 (164) ·
models:run 132 (130) · mcp:act 114 (105) · mcp:read 298 (292) · mcp:carousel 117 (110) · mcp:models 133 (130) · mcp:manage 229 (225) ·
carousel:bulk 75 (64) · mcp:notes 48 (92 tools) · every other golden unchanged (carousel:golden cannot run in a clone without its
untracked samples) · build clean. The worker redeploys with this push (src/lib changed). Fable walks inside the team after BOTH jobs are
green: Prepare → the run's measure / character / llm steps on a moved character, the poster route, Upscale's source check (via the DB).

**Applied + pushed (Fable, on Daniel's standing word "just apply and push when ready").** phase-cb APPLIED 18:49:33Z (the daily backup COMPLETED 01:18Z confirmed first; 2 seed rows). Pushed as bfad511 (18:49Z; the features session's local 2649c6b went out beneath it) → run 42087989317 green (Vercel 18:56:47Z, the worker 18:59:04Z — the worker-change rule now matches any src/lib/**) → prod-api-session-check 7/7 → **the live check**: as daniel in the team, `POST /api/studio/prepare` for Anna Lush with a Trending reel (`trends/profiles/…/….mp4`) answered 200 and the run (6b10a7af) went measure · character · llm · scripts all done, paused before the model step — the very steps that refused this afternoon (one ≈ $0.01 LLM call, no video). Open: the July-2026 gmail login's id for daniel's personal account (nowhere recorded — its 20 generations stay display-only there).
