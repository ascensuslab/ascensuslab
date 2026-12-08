# 2026-12-08 · OP11 · Show older's "Reading…" lasts until its read lands; the run view's tiles stop prefetching

**Show older's loading state.** When a read was already in flight (the 10 s poll, a Realtime nudge),
`load("older")` set the queue flag and returned at once. The button went back to "Show older" before the queued pass
that reads the older page had landed (the audit's find). Now every load returns `pass`, the promise of the read
running now. Its do/while runs the queued pass before it settles, so `showOlder`'s `.finally` turns "Reading…" off only
once the older rows are in.

**The run view's links.** `RunView.tsx`'s output tiles (desktop and phone) and its two Open in the Studio buttons are
now `prefetch={false}`. Counted live on a batch of 100 items, opening it sent 180 RSC prefetches of
`/history/<run>/c-0NN` within 4 s, plus 10 for the shell's links. The crumbs and Back to /history keep their prefetch:
one page, often used.

**Pins.** history-ui-golden LS1 (a busy load returns the running pass; each load sets and returns it; the do/while
takes the queued pass; Show older ends "Reading…" on that promise) and LS2 (2 tile links + 2 Studio buttons without
prefetch, the 3 links to /history with it). Planted: a busy load returning nothing → LS1 red.
