# SM1 — Studio sessions: "Only my sessions", and a manager deletes only their own (2026-12-12)

**Asked (Bartolic, 12-12 15:15Z):** "in the sessions menu, there should be an option to show only my sessions … the
sessions you created" (team sessions stay visible to everyone; a personal filter) and "can managers delete sessions? …
they should be able to delete their own sessions, the ones they made."

## What was true
- A session (workflow_presets, slug `studio:session`, the team account's row) kept no maker. Everyone on the account saw,
  renamed, cleared and deleted every session: `DELETE /api/studio/sessions` checked only the account, never the role.
  So a manager could delete anyone's session (only the last one stays).

## What changed
- **The maker:** `POST /api/studio/sessions` writes `values.by` = the signed-in PERSON (`user.actorId`), never the
  account (Adam's agent and every seat make sessions on the same team account). `StudioSession.by` carries it to the
  page. The Studio's auto-made first session (a GET, it holds everyone's earlier tries) keeps none.
- **"Only my sessions"** (Sessions ⋯ menu, under a separator; a ✓ row, `menuitemcheckbox`): the chips are the sessions
  the person made, plus the open one (a try opened by its link still switches to its own session). Turning it on while
  another person's session is open opens the person's newest. Kept per browser and person (localStorage
  `studio-sessmine:v1` per keeper). Off for someone who has made none (the row is dimmed, tip "You have not made a
  session yet"); deleting your last own one turns it off. The filter is the page's only: the open read is unchanged.
- **Delete:** `mayDeleteSession` (lib/studio/session.ts) is the one rule, used by the menu and the server: an owner any
  session, a manager only the ones they made; a session with no maker recorded = owners only. A manager's DELETE of
  another's answers 403 "Only an owner can delete a session someone else made." and nothing goes (the US1 folded rows
  included). The role is the request's, so "View as a manager" (VA1) is refused the same way. The menu's Delete is
  dimmed with that tip.
- **Unchanged:** Rename, Clear and Select › Remove from session stay open to every seat on every session (not asked).

## The older sessions
`supabase/2026-12-12-sm1-session-makers.sql` fills `by` from the account's event log (each POST is an account_events row
with the person, a few ms after the session row): all 15 match (12 daniel, 2 adam, 1 Simon). APPLIED 12-12 ≈ 15:40Z on
his card "Merge and fill in older makers", after PR 348 went live: 15/15 sessions have a maker.

## Proof
`unified-studio` golden G (29/29): shownSessions, mayDeleteSession, createSession writes `by`, deleteSession over a fake
table (manager refused 403 on another's / an unrecorded / a fold with one, deletes their own; owner any). Harness screens
of the real useSessions + SessionTabs (owner, manager; 1440 light + dark, 390): /mnt/project-files/sessions-mine-sm1/.
No logged-in walk (the service key reveal is refused from this thread).
