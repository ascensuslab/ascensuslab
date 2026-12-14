# VL1 · Slow videos play from a copy with its index first (2026-12-14)

**Ask (Bartolic, 12-14 17:17Z):** "also same issues with videos they are slow to load i believe".

**Cause (measured, not R2).** All 37 videos made 12-07 → 12-14 and 40 Trending reels, checked by their bytes and timed
in a browser on a throttled line (CDP, 40 ms latency, fresh cache each run).
- **Seedance 2.5** (12 of the 37) is the slow one. Every file keeps its index (`moov`) at the END, after a signed C2PA
  provenance box (top-level `uuid` d8fec3d6-…): OP12 D2's `moveMoovFirst` stores such a file as sent on purpose, because
  moving the index breaks the signature. They run at 7–23 Mbit/s, most of them H.265 at 1248×1664. At 40 Mbit/s their
  first frame took 1.0–2.1 s (three requests: the start, the end for the index, the start again). Every other video took
  0.1–0.6 s. At 15 Mbit/s the 32 MB clip waited 7 s before it played, and at 8 Mbit/s it never played within 12 s.
- **Older videos too.** A dry run over the 288 videos made 11-14 → 12-14 found 236 with the index at the end: 199 of the
  201 Wan 3.0 Prime reels (the November runs), 16 Wan 3.0, the Seedance ones and a few more. They were stored before
  OP12 D2 (12-08), when the old remux often left files as sent. 123 of them are also over 10 Mbit/s (Wan Prime up to
  38.7).
- Everything made since 12-08 plays well apart from Seedance: HappyWan 480p 3–6 Mbit/s, lip-sync 2–4, Wan 3.0 720p
  8–10, all with the index first.
  Trending store reels are 0.5–3 Mbit/s with the index first, and their posters (`<name>.jpg`, 15–120 KB) exist. The 75.6k
  items still on the agency's Worker host are cached there (HIT) and come back as fast as ours. Some exist only there,
  so their URLs are not rewritten.
- Storage is fine: range requests work, `cache-control: public, max-age=31536000, immutable`, and a cold file costs
  0.3–0.75 s once. Posters show in 0.1–0.6 s.
- The players are fine. Chrome shares one download between two `<video>` elements with the same file, so opening the
  Studio's video in the Lightbox started in 0.08 s. Warming the next video (a hidden `preload="metadata"`) was not
  reliable and pulled up to 9.8 MB for a Seedance neighbour, so it is not done.

**What changed.**
- `lib/playCopy.ts` (pure): the convention `<video key>.play.mp4`. Candidates are videos in someone's folder
  (uploads / generations / characters / wardrobe), never `trends/` or `trending/`, and never a copy itself. The rule:
  a copy when the index is at the end, OR the rate is over 10 Mbit/s, OR the codec is not H.264. The copy is H.264 High,
  4:2:0, with the shorter side at most 720 (never upscaled), crf 23, maxrate 4M, AAC 128k and `+faststart`.
  `playCopyWay`: when the late index is a file's ONLY fault (H.264 at ≤ 10 Mbit/s, ≤ 60 MB), the copy is the original's
  own bytes with the index moved first (`faststart.moveMoovFirst`: no re-encode, the same picture and sound, the same
  size). A move the file refuses (Seedance's C2PA box, a layout it cannot read) falls back to the encode.
- `lib/playCopyServer.ts`:
  - `ensurePlayCopy(url)` reads the original's first 64 KB from the bucket for the box order and ffmpeg's own report for
    codec, size and rate.
  - When a copy is needed, ffmpeg encodes it BY URL into a temp file, and it is put beside the original: immutable,
    `If-None-Match: *` (a racing second writer never rewrites a key the edge may hold), and only if it is lighter.
  - It never throws. The ORIGINAL is only ever read.
  - `makePlayCopiesLater` runs the maker after the answer (`next/server` `after()`), within what the function has left.
    `playCopiesOf` HEADs the copies for the lookup.
- `wanSettle`: both done branches (the Atlas video row and the model run) hand their videos over AFTER the row's write.
  A copy never holds the flip.
- `POST /api/media/play { urls }` → `{ copies }` (≤ 24 per ask, no-store, not logged).
- `components/lightbox/playCopyStore.ts`:
  - MI1's shape: the wants of a moment go out in one request. A copy is kept for the page's life; a "none" is kept for
    60 s, because a copy is made seconds after its video settles.
  - `usePlaySrc(url)`: a known copy plays from the start. Otherwise the original starts, and the copy takes over only if
    its answer comes before the original's first frame. A copy that fails to load falls back to the original.
- The players: the Lightbox's `Player`, the phone `Stage` and the Studio Output's big video (`shared.tsx` `BigVideo`)
  play `usePlaySrc`'s src. Both Lightboxes ask for the video on show and the two beside it together. The poster,
  Download, drag, Compare, Side by side and the tiles' hover keep the original.
- `scripts/ops/play-copies.mts`: the backfill for videos stored before this. It does a dry run by default (each video's
  facts, and whether it would get a copy), and `--write` only on Bartolic's word.

**Numbers.** The 32 MB Seedance clip's copy is 4.8 MB (720×1280, 3.5 Mbit/s, index first). A 23.6 MB H.265 1248×1664
one comes down to 1.5 MB (720×960). Each encode takes 3.7 s on this machine's 4 cores. A pre-December Wan Prime reel (13.2 MB, 7 Mbit/s, index at the end) moved: the same 13.2 MB with
the index first, all 1,097 decoded frames and sound packets identical (framemd5), one request before the first frame
instead of three. Served locally on a throttled line, the Seedance copy's first frame came 3–4× sooner (0.13 / 0.21 / 0.36 s against 0.42 / 0.88 / 1.49 s at 40 / 15 / 8 Mbit/s), and a
≤ 4 Mbit/s file keeps playing at 8 Mbit/s. Dry run on this week's 37 videos: 15 would get a copy (the 12 Seedance, one
HappyWan Prime 1248×1664 at 13.9 Mbit/s, two Wan 3.0 at 11.7–11.9) and 22 play as they are. Over the last 30 days: 243 of
288 (2.7 GB of originals).

**Money.** No paid service is called. The encode runs on Vercel's CPU after the settle's answer: seconds per heavy video,
well under $0.01. An encoded copy adds about 5–20 % of its original's size to R2 storage, a moved copy its full size (≈ 1 GB for
the last 30 days' moved ones: cents a month).

**Trade-offs.** The Lightbox and the Studio show the 720 px copy of a 1248×1664 original, so judge the sharpest detail on
the download, which is the original. A copy made after its video was opened is used from the next open (a "none" holds
60 s).

**Gates.** tsc 0 · lint 0 errors (54 warnings, as on main) · `npm run build` clean (no Turbopack warnings block: the copy's
temp read and the backfill's own ffmpeg spawn carry `turbopackIgnore`) · `play-copy:golden` 58/58 (new) ·
`wan:golden` ok · feed-light 40/40 · media-ids 21/21 · pair-view 28/28 · poster 113/113 · models:run 133/133 · slots:lightbox
51/51 · unified-studio 39/39 · upscale 111/111 · video-mirror 28/28 · warm-routes 8/8 · saved-rank 38/38 · ct, feed:lite,
voice:her all passed. Red, the same as on main: media:ui 84/86, raw-done 176/179, saved 383/384, handoff 28 + 1,
team E/I/M/X, trending:copy 62/65. The switch was checked in a browser harness (the store bundled alone, the lookup and
the files faked): answer before the first frame → copy; after → the original stays; a second player starts on the copy;
a copy that fails → the original. Not walked logged in: the cloud container has no app keys.

**Migration:** none.
