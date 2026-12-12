# 2026-12-12 · OP11 · History's first read starts with the document

**What.** A document load of `/history` starts the page's full read (`GET /api/history/read?k=1&trash=1`, PR 318) from a
boot script in the root layout, instead of after the page's code. The hook's first pass (nothing held yet, page scale 1)
takes that answer once, when it is a clean answer of the right shape and started under 10 s ago; anything else is the
normal route read, then the browser's own reads, as before. New: `src/lib/early/historyEarly.ts` (`HISTORY_EARLY_BOOT`,
`takeHistoryEarly`, the one URL builder `historyReadUrl`), `historyRoute.ts` `readHistoryFirst`, one line in the hook.

**Why.** History's cold open on www (12-12, 4 fresh contexts, cache off): the first rows at 1.70 to 1.84 s. The read
left at 1.0 s: after the scripts (0.68 s) and the Realtime channel's `/auth/v1/user` (0.75 to 0.99 s), which the mount
read waits behind. The server's part is about 220 ms. Starting the read with the document takes that wait out.

**Shape (the Studio's, OP9 327).** The boot is an async inline **module**, right after the Studio's, ahead of the theme
script: a plain inline script waits for every stylesheet ahead of it and holds the parser there, so it would leave only
once the stylesheets are in. The take leaves a taken mark on window (`__rsHistoryEarlyTaken`, set before anything is read),
and the boot returns when it finds it, so a boot that runs late never fires a read nobody takes.

**The window.** The snapshot is read before the Realtime channel joins. A run it shows running that finishes before the
join sends no event; the hook's 10 s poll while anything runs reads it again (a live re-read: direct reads, never the
early answer). A run that starts and ends entirely inside that gap is not shown until the next change, the same gap the
mount read always had (it runs right after `subscribe()`, before the join), now about half a second wider.

**Proof.**
- Built page (`.next/server/app/login.html`) served as `/history`, its stylesheets held 600 ms: the read left at 652 / 625
  ms before (the boot as a plain script after the Library's), 21 / 23 ms after. One read each, 0 page errors
  (`audit-1207/wave3/op11-early/built-probe-history.cjs`).
- The real hook in Chromium (the audit's harness, `op11-early/run3.cjs`): an early snapshot showing a run running, the run
  finished inside the window: 0 route GETs, shown running at 97 ms, shown finished at 10,106 ms (the poll's one live
  re-read). With the poll planted out it stays running. An early read 11 s old is dropped (one route GET). A boot run
  after the take starts nothing.

**Pins** (`npm run history:ui-golden`, EB1 to EB6): the boot in a strict-mode vm box (one GET of the hook's own URL,
no-store, same-origin; never throws or rejects; another path or no fetch: nothing; no top-level `this`); a boot that
holds the taken mark asks nothing and writes no key; the take is once, under 10 s, leaves the mark; `readHistoryFirst`
fallbacks; the layout's async module ahead of every plain inline script; the poll's wiring and `live`; React renders the
module as written; a build newer than the layout carries it once ahead of every plain inline script (skipped, and said
so, when there is none). Plants red: the boot ignoring the mark, no mark, the mark only when something is taken, a
sloppy-only assignment, a top-level `this`, a plain script in the layout, no poll, the live pass taking the early read.
