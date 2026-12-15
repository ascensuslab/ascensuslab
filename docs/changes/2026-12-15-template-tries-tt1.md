# TT1 · Studio › Templates: every try of a template shows, whatever its age (2026-12-15)

**Report (the owner):** videos made with some templates no longer showed under them on `/studio/templates` ("0 tries",
"Nothing made with it yet"), though they were made.

**Cause (confirmed in the code):** the page (`TemplatesPage.tsx` `readStudioRuns`) read only the account's newest
`MAX_TRIES = 1000` top-level Studio runs (`workflow_runs`, `params->>source = 'studio'`, newest first) and matched those to
the templates (`templateTries`). Once the account passed 1,000 Studio runs, every try older than the 1,000th fell out of
every template, and the left list's counts dropped with them. Not the cause: row security — since the team accounts
(phase-by) `workflow_runs` is read through `acting_account_id()` and every run is stored under the account, so a team
member's tries were never hidden.

**Fix:**
- `GET /api/studio/template-tries` (session auth, the account's own like `/api/studio/templates`, service-role reads
  scoped to it; `lib/studio/templateTriesServer.ts`) reads, whatever their age, every page of:
  - the runs stamped with a template (`params->studio->template->>id` or `->basedOn->>id` not null), and
  - the runs whose prompt starts like a saved template's current text (a LIKE on its first 60 characters, the characters
    that would need escaping turned into `_`), kept only when `templateTries` gives them as `same` tries.
  Light columns only (id, created_at, the stamp's model, template, basedOn, edited, prompt); each distinct prompt goes
  once in the answer (`lib/studio/templateTriesRead.ts` `packRuns`).
- The page applies the same rules as before on that answer (`templateTries` / `templateStanding`: edited → "Show
  edited", removed by hand → not listed, same prompt), so the list's counts are the true counts. Deleted templates with
  tries stay listed; Select / Remove from template, Use in Studio, the lightbox and Grid / List are unchanged.
- A template shows its newest 120 tries, then "Show 120 more" (· "n of N shown"); the files (`useTries`) and the
  references ("Made from", the List view) are read for the shown tries only. After Edit prompt the tries are read again
  (a no-template try whose prompt is the new text now belongs to it).

**The Studio's strip** ("Your tries" and its template filter) reads the open session's tries, paged further back with
`older()`: its counts are the loaded tries of that session by design, not an account-wide cap. Unchanged.

**Speed:** the reads use the filters of `workflow_runs_studio_top_idx` (user_id, created_at desc where parent_run_id is
null and source = studio and params->studio is not null); the template / prompt conditions are checked on those rows.
Fine for thousands of Studio runs. If an account grows to tens of thousands, an index would help (not added — no DDL):
`create index concurrently workflow_runs_studio_tpl_idx on public.workflow_runs (user_id, ((params->'studio'->'template'->>'id')), created_at desc) where parent_run_id is null and (params->>'source') = 'studio';`
(and the same on `basedOn`).

**Proof:** `npm run studio:template-tries-golden` — a template whose 255 tries are all older than the 1,000 newest runs
(0 before) shows all 255 with the right count, through a fake PostgREST (its filters, `or` grammar, LIKE, 1,000-row
pages); the result equals the rules applied to every run of the account; `same`, past texts, edited and `out` unchanged.
