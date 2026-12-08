# 2026-12-08 · OP9 A1 · Open in Studio switches to the try's own session

**Ask (Bartolic, 12-08, his answer 4 on the audit report: "switch to the try's own session").** A try opened by its link
(`/studio?open=<run>`: History, the Lightbox, Open in Studio) that belongs to another Studio session filled the bar, but
the strip stayed filtered to the open session, so the try was not in it and Output showed that session's newest try
(repro: `night/op8.md`, `?open=f376e1ef…` while "Outfit extraction test" was open → bar Wan 3.0, Output Try 40 GPT Image).

**Now.** The opened try waits for the sessions; its session is opened (through the tabs' own `pick`, so it is kept per
browser like a tap on the tab) and the try is put in it, so the bar, the strip and Output agree. Once per opened run.

**The rule (pure, `lib/studio/session.ts`):**
- `sessionOfOpened(stamp, list, openId)`: the session whose id is the try's stamp, or that folded that id in (US1
  `mergedIds`); a try with no stamp (made before sessions) → the first session (`earlier`; the open one when it is a first
  session); a stamp no listed session holds (deleted, or another Studio's in an image / video scope) → the open session
  (useSessions' rule: the kept id, else the newest); no sessions (unread / empty) → null, no switch (the strip shows every try).
- `visitOf` / `shownInSession` / `outOfStrip`: the opened try carries `visit` = the time of the open and its tile keys
  already out of that session then. It shows there although it was made before a Clear pressed BEFORE the open, or
  taken out BEFORE the open (he asked for it); a Clear or a Remove pressed AFTER the open treats it like any other try
  (the audit's read, point 1). A Remove pressed after the open ends the exemption for the keys it names
  (`unvisited`, `runs.unvisit` beside `sessions.removeTries`): a try out before the open, opened, then removed again goes. For this visit only: nothing is written to the session; another session never shows it.
  Every other try: `inSession` / `isOut` exactly as before.
- Once per hand-off, keyed by the opened object (not the run id): the same try opened again later in the visit, after a
  tab tap, switches again (the audit's read, point 2).
- The carousel path (`builtin:carousel` runs) takes the same route (its stamp's session).
- `?from=` (an old generation, OS2) is unchanged: it has no session.

**Files:** `src/lib/studio/session.ts`, `src/components/studio/play/StudioPlay.tsx` (the `opened` state + one effect),
`src/components/studio/play/useStudioRuns.ts` (`visit` on `StudioTry`; the two filters); golden
`scripts/studio-open-session-golden.mts` (`npm run studio-open-session:golden`, 43 checks); repins (source pins of the
lines this changes, same meaning): `character-swap-golden` K "?open=<run> puts that run in the strip" (now `setOpened`,
then `addTryRef.current({ ...opened, session: to, visit: visitOf(…) })`), `unified-studio-golden` E wiring (`outOfStrip`).

**Gates:** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (49 warnings, as main) · `wan:golden` 7/7 ·
`studio-open-session:golden` 43/43 · touched goldens: character-swap, character-swap-video, unified-studio fail with
identical lines on main 559de07 and on this head; clean-batch, draw, library-handoff, describe-generate,
outfit-extraction, raw-done, template-prompts green · `npm run build` clean (no Turbopack warnings block).

**Numbers:** a behaviour fix, no time change expected (the try's session read is the same one read; a switch re-reads
the strip once, as a tab tap does). **Walk:** by the helper thread "Run database checks for the audit" on a dev server (this thread's guard refused the
admin sign-in link's key).

**Migration?** None.
