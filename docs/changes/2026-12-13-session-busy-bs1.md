# BS1 · Sessions with running tries can't be deleted; a try whose session is gone joins yours; "Only my sessions" tag

2026-12-13 · asked by Bartolic in the project thread.

## His words
- "What happens if I queue a generation and then try to delete that session where that generation is being done? I believe
  in that case we should just not be able to delete the session."
- On the running-jobs tray: a run from a deleted session, clicked, shows inside the session he is in. "It's okay … it's
  better if it appears in the current session we're in. However, the logic for that should be consistent."
- "When only my sessions are shown … It should be displayed like a tag next to the three dots."

## What happened before
Deleting a session removed its `workflow_presets` row only. A queued or running try kept going on the worker, its picture
landed in History and All generations (nothing lost, nothing charged twice), but no session held its stamp any more, so it
left the Studio strip. A tray click (`?show=`) fell through `sessionOfOpened`'s "no session holds it" branch: the try showed
in the open session for that visit only, and was gone again after a reload.

## What changed
- **Delete is refused while a try in the session is queued or running**, for everyone (owners too). "In the session" = the
  strip's rule (`busyCount`): stamped with it or a folded id (US1), unstamped for a first session (strip pages only), made
  after its Clear, not taken out by hand. Paused tries (waiting for you) don't block: 18 old paused Studio runs would have
  pinned Session 1 for ever.
  - Server: `deleteSession` reads the rows, then the account's live Studio runs stamped with them
    (`workflow_runs_user_open_idx`), 409 with `SESSION_WORDS.busy(n)`.
  - `GET /api/studio/sessions?busy=<id>[&merged=]` → `{ id, running }`; the ⋯ menu asks it when it opens and greys Delete
    with a "N running" tag (`.nt`), its title the why. A race (Generate after the menu read) still gets the 409: the
    optimistic delete is undone and the toast says why.
- **One rule for a try whose session is gone** (`holderOf` null): opened by its link (tray `?show=`, Open in Studio `?open=`)
  it joins the session you are in for good: `PATCH /api/studio/sessions { id, adopt: <run> }` moves its
  `params.studio.session` (guarded on state + old stamp). A try a session holds, or one still moving (the worker writes its
  params), is refused 409 and keeps the visit-only placement. 404 (not a Studio strip try) is silent too.
- **"Only my sessions" tag** beside ⋯ while the filter is on (`.st-sessmine`, the pickers' tag look at header size); plain,
  no click action (not asked).

## Files
`lib/studio/session.ts` (`holderOf`, `busyCount`, `SESSION_BUSY_STATES`, words), `lib/studio/sessions.ts`
(`runningInSession`, `deleteSession` 409, `adoptTry`), `api/studio/sessions/route.ts`, `session/useSessions.ts`
(`running`, `adopt`), `session/SessionTabs.tsx`, `StudioPlay.tsx` (the opened effect), `play.css`, `lib/runTray/model.ts`
(comment).

## Gates
tsc 0 · eslint 0 errors · build clean · unified-studio golden 39/39 (new I) · studio-open-session 46/46 (holderOf) ·
studio-open-kept 108/108 (repinned: the hook's return now hands out `running, adopt`) · studio-open 80/80 · studio-open-one
73/73 · studio-play 140/140 · studio-keep 39/39 · run-tray 25/25 · wan 7/7. saved golden 316/317 = red on main too (dev
pages without saved.css). Look: harness of the real SessionTabs + CSS (`/mnt/project-files/session-busy-bs1/`); no
logged-in walk (no app keys in this container).
