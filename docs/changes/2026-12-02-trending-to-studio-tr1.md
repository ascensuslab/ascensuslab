# TR1 · Trending reels into the Studio, faster (2026-12-02)

Bartolic: putting a Trending reel into the Video Studio's bar "takes longer than it should — aren't they already in our storage?"

**What happened per reel** (land.ts → lib/trending/bringOver.ts), one reel after the other for "Put N in the bar":
1. `POST /api/studio/clip` — re-reads the item from the store. Trending reels ARE already on our storage (the store's
   shared copy, `trending/{network}/{id}/0.mp4`, made when the reel arrives), so this is only a database read and passes
   the stored URL through. A profile-library reel not copied yet is copied here (download from the agency + upload).
2. Longer than 14 s (Character swap's reel cap, most reels) → `POST /api/video/trim`: ffmpeg on Vercel reads the reel
   and RE-ENCODES its first 14 s (x264, CRF 18) into a new file. This is the slow part (seconds to tens of seconds per
   reel) and it was done again, into a new file, every time the same reel was put in.
3. "Put N in the bar" awaited each reel's 1 + 2 before starting the next.

**TR1:**
- `trimServer.trimClip`: the cut's key is its own (`uploads/{user}/trim-{hash of url · start · length}.mp4`, its
  seconds / width / height in the object's metadata). The same cut asked again = a HEAD and the stored file — no download,
  no encode. Same bytes, same command; nothing else changes (the MCP and the old Studio share it and gain the same).
- `bringOver.bringTrending`: one bring-over per reel / slide and cut length per page load (a memo; a failure is forgotten).
- `useBar.landAll`: the copies and cuts start together, 4 at a time (`warmTrending`); the bar still lands them in order.
- Golden: `npm run poster:golden` — the cut's key repinned (TR1 REPIN) + "the same cut again is the stored one".

No cost change (no paid call involved; the trim is our own server). Not done: a cut made without a re-encode (`-c copy`)
would be instant but cuts on keyframes, so the clip's length could change — that would change results; not taken.

## TR2 · "Bringing it over" where it lands (same day)
Bartolic: the "Bringing it over" chip sat in the middle of the bar (over her references); it belongs where the reel goes.
`useBar` counts what is on its way per bar place (`incoming`; Put N counts all N in at once); `useIncoming(id)`; a place
with `BarPlace.showsIncoming` (Character swap's swap-reel / swap-picture) draws a waiting tile per item after the ones in
it ("Bringing it over…", `PicSlot.busy`), and the bar's centred chip leaves those out (uploads and other places keep it).
