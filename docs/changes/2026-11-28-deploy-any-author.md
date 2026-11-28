# AD1 · The deploy Action ships anyone's commits (2026-11-28)

**Why.** On Vercel Pro, a deploy whose git commit author is not a member of the Vercel team is BLOCKED. Adam's HA1 push
(568d5f2, adam.mgmt.pro@gmail.com) was refused at 04:12Z, and Daniel got an "Add collaborator" email. A deploying seat
costs $20 a month. Bartolic chose the free fix ("change it so adam can push too").

**What.** `.github/workflows/deploy.yml`'s deploy step removes `.git` before `vercel deploy`, so no commit author goes up.
The deployment belongs to the Action's token. The commit and the GitHub actor go along as `--meta commit=… --meta actor=…`,
and the run summary still names the short sha.

**What it means.** Push access to `main` on GitHub is the only gate on who can ship. Vercel's dashboard no longer shows a
commit message or author on production deployments. Read the `commit` meta, or the Action run, instead.

HA1 itself went live earlier the same morning through an empty commit under Daniel (3f5339e) and a manual run.
