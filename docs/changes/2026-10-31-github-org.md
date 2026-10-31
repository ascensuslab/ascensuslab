# 2026-10-31 · GitHub organisation `ascensuslab` — the repository moved in (Adam's onboarding, step 1)

**Ask.** Daniel, 2026-10-31: "I want Adam to be on his GitHub and be a contributor"; then "what needs to be done and tested before we
give out the access … making a test GitHub account, and testing everything, can we start this?" — and, on the form, "the organization
belongs to my personal account" (Fable's advice: the only difference is the billing party; no technical complication).

**Done (Fable, by API with `GITHUB_TOKEN`, a classic PAT with `admin:org` + `repo`).**
- Daniel made the organisation `ascensuslab` (Free, 13:38Z; `members_can_create_repositories` on; Actions policy: all repositories, all
  actions; default workflow permissions read-only).
- `POST /repos/workordie/ascensuslab/transfer {"new_owner":"ascensuslab"}` → 202; `GET /repos/ascensuslab/ascensuslab` 200 five seconds
  later (Organization, private). Kept, as the GitHub docs promise for secrets, webhooks and deploy keys: the 4 Actions secrets
  (`TRIGGER_ACCESS_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_TOKEN`), the variable `TRIGGER_PROJECT_REF`, Actions enabled;
  `workordie` stays admin. The old URL redirects (clone / fetch / push) — never re-create a repo at `workordie/ascensuslab`, that kills the
  redirect. This folder's `origin` re-pointed to `git@github.com:ascensuslab/ascensuslab.git` (one checkout serves both sessions).
- Docs: `CLAUDE.md` (the code home), `SETUP.md` §2 (status), `REPORT.md` (Adam's line), this log, CHANGELOG.
- **The proof the deploy path survived: run 41207336726** (`workflow_dispatch` on 44b3e22, 13:50–13:54Z, both jobs green; Vercel's production
  deployment 44b3e22 now reads `ascensuslab/ascensuslab`). The docs-only commit itself started NO run — by design: the workflow's
  `paths-ignore` skips `docs/**`, `*.md`, `supabase/**`, `scripts/ops/**` (so none of today's "Docs only" pushes ever deployed; a
  docs-only push is never the test). Lesson kept here.

**Facts for later.** A Free organisation: private repos with unlimited collaborators; NO branch protection on private repos (same as the
personal Free plan today — both push to `main`, the Action deploys); Actions on private repos are metered as a $12/month included
allowance (≈ 5 ¢ per deploy run → ≈ 250 runs/month; runs stop at the limit until it is raised). GitHub Team ($4/user/month) if protection
is ever wanted.

**Adam invited (13:55Z).** Daniel: "we will skip the test account step, his real github is adammgmtt" → `PUT /orgs/ascensuslab/memberships/adammgmtt
{"role":"admin"}` → the invitation is pending (role admin = organisation **Owner**, exactly Daniel's standing). Adam accepts it from his own
account (github.com/ascensuslab, or the e-mail); his agent then uses HIS personal access token (`repo`, `workflow`) — nothing of Daniel's.
The rehearsal with a test account was skipped on Daniel's word; the dispatch run above is the deploy-path proof.
