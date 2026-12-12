# 2026-12-12 · OP9 · An early Studio read that never answers is dropped after 4 s; the lock check's last pins

**What.**
- `openEarly.ts`: a taken early open read (the press's, or the document's boot read) that has not answered within
  `EARLY_DEADLINE_MS` (4 s) of the take rejects, so `useSessions` asks the normal read. A late answer is ignored.
  Before this, a stuck connection left the Studio without its sessions until a reload, because the taken promise had no
  deadline (the audit's follow-up since 277).
- `middleware.ts` (M2's follow-up from the audit's read): when the background step finds no access token to re-check
  with, it takes the block path (reads in the request) instead of leaving a stale entry standing with no re-check.
- `mw-hops` golden runs the **real middleware** offline. It uses a signed-in session (a JWT signed by a test key, the
  keys served by a fake well-known URL) and a fake REST answer for the profile read. The cases: a locked account with
  no entry → 307 to `/login?error=deactivated`, no entry left; an active account → read once, then "cached" within 15 s;
  20 s later and switched off → one more page with desc "background", the re-check by a plain fetch with the person's
  token, then a 307. Before this, removing the 307 in the block path turned nothing red.

Goldens: `studio-open` 66, `mw-hops` 22.
