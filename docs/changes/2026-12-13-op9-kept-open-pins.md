# 2026-12-13 · OP9 (vi) · The held session changes are pinned; the Studio page's golden runs again

These are the audit's owed items after #380.

**The held changes, pinned.** While a kept open answer shows, a change to the sessions waits for the fresh answer.
That covers add, rename, clear, delete, taking tries out, and "Only my sessions". On main, deleting the line that ran
the queue stayed green. The queue is now `src/components/studio/play/session/holdQueue.ts`, a pure helper that
useSessions keeps. `studio-open-kept` (106) pins:
- the queue itself: held while a kept answer shows; made in the order asked once released; made at once otherwise;
  never twice; dropped when the visit's read went away;
- the wiring: the effect on `freshIn` releases, and `freshIn` moves after a painted fresh answer and after a failed
  one. The kept paint starts holding, and a read that went away drops what it held.

It also pins the two harmless greens from the audit's read:
- Only a session picked while the kept answer showed stays open.
- A covered id's settled mark is set from its fresh state.

46 plants, all red. Nothing the person sees changes. Local repeat-press walk on the production build: the same as in
#380 (37 / 32 / 35 ms, then the fresh list), 0 errors, 0 non-GET.

**`studio:play-golden` runs again.** It stopped parsing on main: its module graph reaches `FramePick.tsx`, which imports
`frame.css`, and node cannot parse a stylesheet. The script now runs with `tsx --require ./scripts/lib/css-stub.cjs`,
which reads a stylesheet import as nothing, so run it with `npm run studio:play-golden`. Once it ran, 9 checks had gone
stale behind deliberate changes, and each is repinned with its cause named:
- OP8 D5 (#249): links go straight to `/studio?…&kind=` (3 checks).
- AU1 (#356): a draft carries `sounds`, and the @ menu's still takes `audio` (2).
- LB2 (#292): the sent-with thumbs' items come first in the one Lightbox (1).
- RD4 (8be730e): the stage shows a keyed `outUrl`, and the swap stage shows `liveProgress` (2).
- OP12 (#282): a store reel's still is the store's own picture beside it (1).
The result is 139/139.
