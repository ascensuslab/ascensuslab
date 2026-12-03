# OG1 · Originals: which Trending content was used, and what was made from it (2026-12-03)

**Asked** (Bartolic, 12-03): "original content is everything that comes from trending originally … even in saved …
instead of this little plus button … an indicator showing how many times it has been used as reference. If it hasn't
been, there shouldn't be any indicator … if you click on that spot, it should show this specific original content and
everything that has been generated … in all generations … filter it by original content".

**The link** — Saved already points at the Trending item (`saved_items.item_id`), so a save from Trending IS the same
original; nothing new was needed there. What was missing is the run side: a run now records the originals it was given
as `params.originals` (`["<item id>#<n>", …]`, n = the reel 0 or the picture's 0-based index). The run route stamps it
once (`api/workflows/_lib/handlers.ts`) from the run's inputs and Studio page (`lib/originals.ts originalsOf`):
- a file on our storage under a Trending copy's key (`trending/<net>/<id>/<n>.*`, `uploads/<user>/trending/<id>/<n>.*`);
- a picture carrying `origin: { id, n }` — set when Trending / Saved brings a file over (`lib/trending/bringOver.ts`)
  and kept by what is made from it on the way: a reel's frame (`source/land.ts`, the Keyframe tool), a reel cut to its
  first seconds, the Cut-out / Depth tools' stamps. So a drag from Saved into the Studio counts like one from Trending.
No migration. Every engine counts (plain models, Character swap, Carousel, tools) because the stamp is generic.

**The badge** (`components/originals/OriginalBox.tsx`, `useOriginalUses.ts`, `originals.css`) — on every tile of the
Trending Hub, the Studio's Trending and Saved, and the Saved page: a spark + the number of runs that used it (a whole
post's tile counts any of its pictures); nothing when never used. The account's uses are read once per page from
`workflow_runs` (top-level runs with `params.originals`), again on a return to the tab, and live via Realtime.
A click opens THE Lightbox on the original, its rail walking on through every finished output made from it.

**The + it replaced** — the Studio's Trending + is gone on the desktop: a tile goes into the bar by a drag, the
lightbox's "Put in the bar", or Select → "Put N in the bar". The phone has none of those, so its + stays, moved to the
bottom left. The Studio's Saved tiles: + replaced by the badge (drag on the desktop, a tap on the phone still lands it).

**All generations · By original** (`components/originals/OriginalsView.tsx`) — Filter → Show → "By original": the
originals used, newest use first, each with its count; a click shows that original and every output made from it
(any one opens the Lightbox). Items read through `GET /api/originals?ids=`.

**Before today**: runs made before this deploy carry no `params.originals`; they count only once backfilled (a
one-off SQL over the copies' keys in old runs' inputs — frames and cuts of old runs cannot be traced).

Gates: tsc 0, lint 0 errors, originals 17/17 (new), wan 7/7, feed-ui 294/294 (two strings + one regex repinned for
"By original"), trending-ui 278/278, hub 134/134, saved 203/203, character-swap 292/292, character-swap-video 222/222,
studio-play 102/102, studio-keep 37/37, draw 28/28. studio-source 47/49 and workflows' trash rpc stub fail on main too.

## OG1b + OG2 (same day)
- **Fix (OG1b):** Telegram items' ids carry ":" ("-1004285810078:7712"); our storage keys write it "_", so a run counted
  under "-1004285810078_7712" and the tile never matched. The counts now match on the stored form (`segId`), and
  `/api/originals` finds the real id of a stored-form one (LIKE, "_" = any one character).
- **Done by her (OG2, the owner: "if I have Valentine selected … it should already show a tag … done by Valentine … it
  won't show for the old models"):** in the Studio's Trending and Saved, a tile with outputs made for the character picked
  shows "✓ <her name>" at its bottom left (other characters never shown); a click opens only her outputs. The uses now also
  read each run's `params.characterId`.

## OG1c (same day)
The agency's own files sit on our storage under `trends/…` (`trends/media/<file>`, `trends/profiles/<slug>/…`) and ARE a
Trending item's media — their names say nothing of the item. A run that got one without a picture `origin` (an old try
used again, a run from before OG1) was not counted. The run route now looks such files up by path in
`trending_items.media` (`lib/originalsServer.ts`, either storage host). The 130 earlier runs of that kind were backfilled
by SQL on the owner's word.
