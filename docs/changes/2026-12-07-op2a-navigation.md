# OP2a · Clicks paint at once; a page seen in the last 30 s comes back without the server (2026-12-07)

Wave 2 of the 12-07 audit (report https://claude.ai/artifact/TC5ZmmfLjd9ULuJPDTFWWe), slice OP2, first half. Daniel's
word on the wave-2 card, 12-07 13:25Z: "Start, merge each as it passes".

## What changed

1. **`src/app/(app)/loading.tsx`** (finding PF-2): one loading boundary for every (app) page. Next now prefetches each
   section's shell, so a click in the top strip or the tab bar switches the tab and shows a thin bar at the top of the
   page area at once, instead of freezing on the old page until middleware + the server pass answer. The bar fades in
   after 120 ms (a fast switch never flashes it); reduced motion = a still line. `src/components/shell/pageLoading.css`.
2. **`experimental.staleTimes = { dynamic: 30, static: 180 }`** in `next.config.ts` (PF-2): the router keeps a page it
   rendered for 30 s, so going back to a section seen moments ago makes no server request.
   **Which pages rely on the server render for fresh data** (checked before turning it on): none. Feed, Trending,
   Library, Saved, History, Characters, the Studio, Trash, Playground all read in the browser on mount, and a page is
   remounted on every visit, so a Clean in the Library or a move in Saved shows on the next visit as before. Server
   passes: redirects (`o/[labId]`, `playground`, `history/[run]`, legacy Studio paths), a stable flag (the Feed's
   `trashReady`), and `o/[labId]?open=apply`, which renders a finished output and the character names from server reads
   (at most 30 s old on the same URL; nothing there changes after a write in the app). `router.refresh()` (account name, sign-in) still drops the cache.
3. **The Feed reads its newest 100 once on open** (PF-11, `useJobsFeed.ts`, `feed/feedReads.ts`): the second select
   after `/api/reconcile` runs only when the sweep moved something (`sweepMoved`: a row settled, or a workflow run woken
   or ended); a row still in flight is read by id on the active poll anyway. The window's focus reads only the rows
   created after the **server read mark** (`nextReadMark`): the newest created_at that every server read so far covered
   in full. Only the newest-100 select and a newer-only read that came back short of 100 move it; a row heard through
   Realtime never does, because the socket can drop while the tab is hidden and come back with only the rows after the
   gap (the account is shared: a teammate's new row must not hide the rows made and finished inside the gap — the audit
   thread's review). No mark yet = the newest 100 as before. Columns unchanged (the cards need `params`).
   A third newest-100 read on open came from `useFeedJobs`' "an open run has no row here yet" refresh, which fired
   before the hydrate answered; the mount's reads now count as its last, as they already did for the focus. Measured on
   the admin account: 2 × 764 kB → 1 × 764 kB on open; a focus 13 s later: 7 kB (one new row).

## Measured (local `next build` + `next start`, admin account, headless Chromium 1440)

Click timing, /characters → /trending → … with **800 ms added to every `?_rsc` request** (the live site's server time
is 0.5–2.5 s per request, walk-results.md):

| | main (a1451e3) | this branch |
| --- | --- | --- |
| click → anything changes on screen | 820–890 ms | 4–17 ms |
| click → the page (first visit) | 840–940 ms | 860–1 010 ms |
| click → the page (seen < 30 s ago) | 840 ms, 1–5 `?_rsc` requests | 22–26 ms, 0 requests |

With no added delay (local server answers in 12–25 ms) the first visit shows the page ~300 ms later than main (React
reveals a Suspense fallback's content no sooner than 300 ms after it showed); on the live site's 0.5–2.5 s that cost
is inside the wait. Bundle: unchanged (+0.2 kB, `bundle.cjs`). Feed open: 2 → 1 newest-100 reads when nothing was
stuck; each focus after 12 s: 100 rows → only new rows (usually 0).

Screenshots for Bartolic (the one visible change): the screen 0.2 s after a click on Trending Hub with 800 ms server
time, before and after, 1440 and 390 (`audit-1207/op2/click-*.png` in the project files): before = the old page still
there; after = the tab switched, the page area empty with the thin bar.

Live prefetch numbers (A4, before 0.5–2.5 s each): re-measure after deploy.

## Gates
tsc 0 · lint 0 errors (48 warnings, as main) · wan 7/7 · build clean · goldens = main's except `cache-golden`
(focus-read pin repinned to the new read, 4 checks added: 102/104, the same 2 failures as main) and `clean-batch`
(its live part H runs only with a `.env.local`; 47/47 offline as main). Walk: 9 pages × 1440 light, 1440 dark, 390:
the same responses as main (403 `/api/ct-export/models` and 404 `/api/trending/voices` for the admin account, both
gates), 0 page errors.
