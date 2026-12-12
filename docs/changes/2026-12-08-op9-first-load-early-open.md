# 2026-12-08 · OP9 · A document load of /studio starts its open read with the document

**What.** The Studio keeps a hint in localStorage (`studio-open-hint:v1` = `{ who, kept }`: the keeper and the session it
keeps open, or `null` when none is kept yet, so a browser that never picked a session tab gains too). It is written when
the Studio reads or picks the kept session, and removed on sign-out and when there is no keeper.
An inline script in the root layout (`STUDIO_EARLY_BOOT`, beside the Library's) runs on a document load of `/studio`
with a hint. It writes the start time first, then starts the same `GET /api/studio/open?studio=all&kept=…` that
`useSessions` makes, with or without the kept id (one URL builder, `openUrlOf`, in `src/lib/studio/studioEarly.ts`), and keeps the promise on
window. The promise never rejects. `takeStarted` takes it once, only for the same keeper and kept id (null matches only null), under 10 s, and
clears every key whenever it is called. An answer that is not clean rejects, so `useSessions` reads as before.

**Why.** On www with the cache off, the open read left 0.65–1.05 s after the first script (the chunks download). Walk:
`audit-1207/wave3/walks/results-first-load.md`; plan and candidates: `audit-1207/wave3/op9.md` "First load".

**Not changed.** The route, the server, and the page's rendering. Every `/studio` query asks the same first read
(`?open=` switches session after it), so the script does not read the query. A stale hint (another keeper, another
kept id) costs one extra read and never shows a wrong strip. One line in `AccountMenu` (sign-out clears the hint).
Golden: `npm run studio-open:golden` (62). Resumed 2026-12-12 after his pause: the audit's hold item (kept may be null) built and pinned.
