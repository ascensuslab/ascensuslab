# LS1 · Every Lightbox draws the 1200 px screen picture first, the original over it (2026-12-14)

**Ask (Bartolic, 12-14 14:27Z):** "also images take longer time to load when in lightbox is that an issue on R2 side with
thumbnails?"

**Cause (measured, not R2).** R2 and the resized pictures answer quickly: a 1200 px WebP variant (`displayUrl`) is
0.11–0.30 MB and comes back in 0.18–0.29 s from the cloud (0.6–0.9 s the first time it is made). The originals are big.
In the last 30 h they ran at a median of 5.5 MB for Seedream 5.5 (up to 10.8 MB), 6.0 MB for Grok, 8.6 MB for Nano
Banana 3 and 8.1 MB for grid cuts. Every Lightbox except the Feed's (OP12) and the Library's outfits (RD1f) drew the
ORIGINAL straight away, with nothing under it. The Studio Output, History, Saved, Trending, the characters' references
and the templates all did this. They also preloaded both neighbours' ORIGINALS at the same time (stageRequestOf = url).
Lab at 40 Mbit/s and 40 ms on today's Seedream PNGs (fresh cache each run): the original on show took 3.2–3.6 s when its
two neighbours loaded beside it (today's behaviour), 1.3–1.7 s alone, and the 1200 px WebP 0.11–0.19 s. Even in the
Feed the 400 px tile was soft until the whole original had arrived. Nothing from the last days changed this: the Studio's
Lightbox has drawn the original since LB1 (12-02). Storage headers are fine: `cache-control: public, max-age=31536000,
immutable`, Smart Tiered Cache on, the bucket in WEUR. The Lightbox's id lookup (MI1, POST /api/media/ids) never holds
the picture, and GET /api/originals (the slow `id LIKE`) is not on the Lightbox's path.

**What changed (his 12-08 rule "a lighter picture first, then the full-size one", now on every page).**
- `lightboxModel.stagePictureOf` → `{ url, display, light, tile }`. When the item has no `display`, `light` = the file's
  own `displayUrl` (the 1200 px WebP the Studio's stage already shows, so it opens as a cache hit from there). That also
  covers the raw while Raw is on and a reference's copy, or its original once Original is asked. A file not on our
  storage has no screen picture: it uses its page's tile preview, else nothing, as before. `tile` = the page's tile
  preview (`LbItem.light`, the Feed's 400 px, already cached), drawn under it. It is never the raw's (that preview is the
  graded one's) and never a reference's. `stageRequestOf` (the neighbours ahead) now names the screen picture, never an
  original. The one original ahead (OP12) runs on every page as a result: one at a time, only after the original on show.
- `StagePicture`: the tile (if any) at once; the screen picture over it (invisible until decoded when a tile is under
  it, `.lb-mid`); the original is asked for once the rest is over AND the screen picture is in (`ask = ahead || (want &&
  lit)`), so the two never share the line; it shows only once decoded, as before. A refused transformation falls back
  to the original (`thumbFallback`). Keyed by the file in both stages (the Raw / Original switch starts afresh).
- `PhoneLightbox`: the same stage. `RefStage` (a reference on the phone) draws StagePicture too.
- `lightbox.css`: `img.lb-mid` / `.lb-mid.in`, placed before `.lb-light.off` so the screen picture still leaves under
  the original (a cut-out's transparency never shows it through).
- Download, Open original, Compare, Side by side, Retouch and drag keep the original (`url`). Stored files are untouched.

**Lab after (the new StagePicture bundled alone, 40 Mbit/s, 4 Seedream PNGs):** opened from the Studio (screen picture
cached) the sharp picture shows at 8–17 ms and the original over it at 1.3–1.7 s. In the Feed the tile shows at 4–11 ms,
the sharp picture at 194–230 ms and the original at 1.4–1.7 s. On a page with nothing cached the sharp picture shows at
173–194 ms and the original at 1.4–1.7 s. Before, nothing was sharp until 3.2–3.6 s.

**Money.** Cloudflare counts unique transformations per month ($0.50 per 1,000 past the first 5,000 on Images Paid; on
Images Free new ones fail past 5,000 and fall back to the original). Studio outputs already have their 1200 px variant
(the Studio's stage made it). New ones come from pictures first opened elsewhere and their two neighbours: at most about
$5 a month at today's volume. The plan could not be read from here (the token has no Images analytics).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · build clean · feed-light 40/40 (+ section D), feed:ui 349/349,
slots:lightbox 51/51, characters:ui 196/196, slots:templates 35/35, media:ui 84/86 and raw-done 176/179 (the same reds as
main: the video/preload inventory, All outfits). Repins, each marked "LS1 REPIN": feed-light A/B/C, raw-done I OP1,
feed-ui (t), media-ui (g)(h), slots-lightbox C/D/E, characters-ui (l), slots-templates C6. They pin the server markup's
first paint (now the screen picture) and the stage rule. No logged-in walk of www from the cloud (Vercel bot check).

**Migration?** None.
