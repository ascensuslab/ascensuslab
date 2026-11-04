# 2026-11-04 · TM1b — the team as Atlas does it: the `admin` account is the team, four logins at @ascensuslab.com (Fable — BACKEND; no agent)

**Claim (2026-11-04 21:49Z, in flight).** EDIT `src/lib/team.ts` (the words: login, the domain hint), `src/components/costs/MembersBox.tsx`
(the hint under the login field), `scripts/team-golden.mts` (F repinned), `docs/TEAM.md`. NEW `supabase/team-2026-11/` — `01-login-domain.sql`
(+ rollback), `02-create-client-default.sql`, `03-leftover-logins.sql`, `04-daniel-into-the-team.sql`. Env: `NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN`
= ascensuslab.com on Vercel (production + preview), the Trigger.dev worker and `.env.local` (set 21:46Z — after LB2's build had pulled
its env, before this build). Untouched: everything else of TM1.

**Ask.** Daniel, 2026-11-04 evening, testing TM1: "no how a member is added it should be added via email but we dont have email yet instead
it will be managed internally, so we have 2 seperate accounts, i create a team and then in the team we will have shared content" → "like
exactly how atlas does teams so, ig one account is admin, but then other users will have their own logins like daniel-admin@ascensuslab.com"
→ "yeah also remove the @clients if possible from the email or username or whatever and just have daniel-admin@ascensuslab.com, and then we
will also add adam-admin@ascensuslab.com" → "or just do daniel, adam, then also add andrei and rhein" → "so we will have 4 accounts, if you
have any questions please ask" → (Fable's three questions with defaults: move `daniel`'s own content into the team · adam owner, andrei and
rhein members at $25 a day · delete only the junk `` login) → "push apply, go".

**Decision (the shape).** TM1 already IS the Atlas shape — a seat sees the team's content, no switching — so nothing in the model
changes. The `admin` account (5 characters, 1 633 saves, 319 library pictures, 3 718 generations, 4 keys) is the team. The seats are
logins at the plain domain: `daniel`, `adam`, `andrei`, `rhein` @ascensuslab.com. The client e-mail domain loses "clients." — the env
on both deploy targets, and the stored e-mails of the five existing logins rewritten in the same minutes the build goes live (the
username login appends the BUILD's domain; a full address works throughout). `daniel`'s existing account becomes an owner seat by SQL
with its content moved in (one clashing agency-name link dropped; the per-person tables stay his); adam, andrei and rhein are added by
Daniel in Costs › Members with passwords he chooses (the box now asks for a login at @ascensuslab.com); adam's role flipped to owner by
SQL once he exists (the box makes members). No e-mail is sent: there is no mail yet; an invite by e-mail comes with SMTP.

**The order at the flip.** The push → the Action's build (the new domain inlined) → the /login etag flips → within seconds: 01 (the
e-mails), 02 (create_client's default), 03 (`` goes), 04 (daniel into the team) → the sign-in check with the new address →
the LIVE line. The moved ids: `opus5-changes/2026-11-04-team-logins/04-moved-ids.json` (+ the session scratchpad) — the rollback record.

**Gates.** tsc 0 · lint 0 errors · team 103/103 (F repinned: the login shown with the domain) · shell 120/120. No local build for the
four-line word change — the Action's build is the gate (red = fix forward within 15 min).
