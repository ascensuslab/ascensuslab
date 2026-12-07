# OP8 · D4 — the Studio applies a hand-off once (ST-6, 2026-12-07, overnight)

**The fault:** the effect in `studio/play/StudioPlay.tsx` that loads the kept draft and reads the URL hand-off
(`?open=`, `?from=`, `?engine=`, `?template=`, `?model=`, `?kind=`, `?tool=`, `?handoff=library`) listed `addTry` in its
dependencies. `useStudioRuns`' `add` changes with the session (the list arriving right after mount, a switch, an add or
a delete), so the effect ran again: the draft read again from storage (lost where storage can't be written) and, while
the query was still in the URL, the run applied a second time. Live, `/studio?open=<run>` shows **two** "Opened try"
toasts.

**The fix:** `addTry` is read through a ref (set in an effect; it is only called from the async hand-off, never during
render) and is no longer a dependency. One ref, `urlHanded`, replaces the Library-only `libraryHanded` (RD1q): a query
that hands something over (`HAND_KEYS`) is applied once; while a hand-off has been applied in this visit, a later re-run
(`who` known later) does not load a saved draft over it; a new hand-off query is applied once in turn. A query with no
hand-off key leaves the per-person draft load as it was. The query is forgotten once the URL is clean (the effect runs
again after `router.replace(BASE)`), so the same hand-off twice in one visit (Open in Studio on the same try, the same
reel from the Studio's Trending tab) applies twice; "" marks "this visit had a hand-off".

**Checked:** local production build, `/studio?open=<run>`: one toast and one run read (live: two toasts); the opened try
is selected; the same Open in Studio twice in one visit (client navigation): one toast each, two run reads; 1440 light + dark and 390, 0 console errors. Goldens: two text pins repinned (library-handoff C "the hand-off
once", character-swap K "?open= puts that run in the strip"); every other Studio golden has the same failing lines as
main. tsc 0, lint 0 errors, wan:golden 7/7, build clean.

**Also decided tonight (D2, PR 241 closed on the audit's review):** splitting Trending's making parts out of the Lightbox
saved 7 of 475 kB on All generations and cost Trending a request and a new failure mode (a failed lazy chunk with no
error boundary takes the page down); not worth it. The "skip the characters read off Trending" half saves no request
either (the characters list is one shared cached read the page makes anyway), so it was not kept. The real weight is
`studioView.ts` / `copyModel.ts` through `fromRow.ts` (D5).
