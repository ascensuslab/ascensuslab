# 2026-12-30 · CF1 — our own small pictures (the Cloudflare bill)

**Asked.** Bartolic, 2026-12-30: the Cloudflare invoice was $40.02; "we need to get 10$ monthly".

**Measured.** December's bill = storage (≈ 1,110 GB on average, $16.52) + 41,000 unique image transformations ($18.50 past
the 5,000 included) + the $5 Images plan. Cloudflare counts a picture × a width once per CALENDAR MONTH, so the same tile is
paid again every month. By its own log the transformations are the grids' three widths — 400 (57 %), 200 (25 %), 64 (12 %) —
not the 1200 px display variant (3 %) nor IMG1's crisp widths (1 %).

**Decision.** A tile's small picture is made once, by us, and kept: `small/<width>/<key>.webp` in the public bucket
(≈ 18 KB at 400 px; a month's 41,000 ≈ 0.7 GB ≈ 1 cent). The URL is `<storage>/small/<width>/<path>`; a small Worker on the
storage host answers it: the stored copy, else the app makes it (sharp, ≈ 70 ms), else the original for five minutes. One URL
that always answers, so no page changed: only `thumbUrl` writes another address. 1200 px and the crisp widths stay
Cloudflare's; they fit in the 5,000 a month that are free without the plan. Originals are only read.

**Files.** `src/lib/smallPicture.ts` (the key, the URL, the way back) · `smallPictureServer.ts` (makes one) ·
`api/media/small` (a machine route, `SMALL_PICTURES_SECRET`) · `workers/small-pictures/worker.js` ·
`scripts/ops/small-pictures-worker.mjs` · `thumb.ts` (the switch: `NEXT_PUBLIC_SMALL_PICTURES`), `contentModel.ts`,
`RunTray.tsx`, `crossSite.ts`, `middleware.ts`, `next.config.ts`.

**Turning it on (in this order).** 1. `SMALL_PICTURES_SECRET` on Vercel, then this deploy (the switch is off: nothing
changes). 2. `node scripts/ops/small-pictures-worker.mjs --apply` with the same secret; open one `/small/400/…` URL.
3. `NEXT_PUBLIC_SMALL_PICTURES=on` on Vercel, redeploy. 4. After some days below 5,000 a month, cancel the Images plan
(past the free 5,000 a new size answers an error, `thumbFallback` shows the original, nothing is charged).
**Off again:** the switch off + a redeploy. Staging has no Worker, so its switch stays off.

**Not in this slice.** The storage itself (second copies under `trending/`, the hover previews, old library reels): a
separate step, on the owners' word.

**Gates.** tsc 0 · lint 0 errors · `small-picture:golden` (new) · hardening (the machine path added) · every golden that pins
a resized URL unchanged (the switch is off there) · build. **Migration?** None.
