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
- **The first push from the new home is this commit** — the Action must deploy it (verified in the log line below).

**Facts for later.** A Free organisation: private repos with unlimited collaborators; NO branch protection on private repos (same as the
personal Free plan today — both push to `main`, the Action deploys); Actions on private repos are metered as a $12/month included
allowance (≈ 5 ¢ per deploy run → ≈ 250 runs/month; runs stop at the limit until it is raised). GitHub Team ($4/user/month) if protection
is ever wanted.

**Next (the rehearsal, Daniel's test account standing in for Adam).** Daniel creates the account (Fable never creates accounts) → Fable
invites it as an organisation **Owner** (the role Adam gets) → Daniel accepts, makes a classic PAT (`repo`, `workflow`) → `GITHUB_TOKEN_TEST`
in `.env.fable` → Fable clones with it into the scratchpad, pushes a docs-only commit as that user → the Action deploys it (the proof that a
member's push reaches production) → the account is removed or kept as the template. Then Adam's real invite.
