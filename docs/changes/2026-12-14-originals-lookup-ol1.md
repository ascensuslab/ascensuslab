# OL1 · The Trending originals behind agency files and stored ids: read by id (2026-12-14)

**Why.** MI1's work turned up two slow reads of `trending_items`: 218,760 rows, 607 MB, `id` text under the primary key,
`media` jsonb with no index.
- **The run route's stamp** (`lib/originalsServer.ts originalsOfFiles`) is awaited before the run is written
  (handlers.ts). Every Generate whose inputs name an agency file (`trends/…`) waited for it.
  - It ran one `media @> [{url}]` query per file, in parallel.
  - EXPLAIN ANALYZE on prod, one real file from a run made today: a Seq Scan of **5,544 ms** (35,846 pages read from
    disk). Only one row matches, so `limit 5` never ends it early. Several files meant several full scans, the ~14 s.
- **GET /api/originals** (All generations · By original) ran `like("id", <stored id>)` for each id not found as it is
  (the stored form `segId`, ':' written '_'), in parallel, up to 200.
  - EXPLAIN ANALYZE, two real stored ids: **31,610 ms** and **33,821 ms**.
  - The plan filters the whole primary key, with 148k heap fetches each. Together they made the ~52 s.

**The rule.** Every item id is `profile:<network>:<post>` or a Telegram `<chat>:<message>`. All use A–Z a–z 0–9 _ : -,
none is longer than 80, and every one holds a colon. No two share a stored form. Storage keys cannot hold the colon, so
they write '_'.
- `lib/originals.ts candidateIdsOfPath(path)`, pure:
  - `trends/media/<base>[_s<k>].<ext>` → `<base>` with every '_' a ':', and with the last one;
  - `trends/profiles/<network>_<handle>/[posts/]<name>.<ext>` → `profile:<network>:<name>`, and the name without a
    trailing `_<digits>` (a post's picture is `<post>_<k>`, and a post id may itself end in `_<digits>`, so both);
  - null for a path of neither layout.
- `idCandidatesOfStored(stored)`, pure: every '_' a ':'; `profile_<network>_<post>` → `profile:<network>:<post>`, keeping
  the post's own underscores; the last '_' a ':'.
- `pathShapeOf`, `chunksOf`.

**The reads.**
- `originalsOfFiles`:
  - every candidate of every file, each once, in ONE `select id, media … in("id", …)` read (ID_CHUNK = 100 ids a part;
    a run names ≤ 40 files, so ≤ 80 candidates, one read);
  - OG1c's check, byte for byte: an item's `media[n]` on the file's path → `<id>#<n>`;
  - the hits in the files' order;
  - it never throws, and it is still awaited before createRun.
- A path of a layout the rule does not know keeps OG1c's `media @>` look-up, for that path alone. It logs one warning
  naming the layout (`trends/<folder>/*/*.jpg`: no account, no id), so a new layout from Adam's side shows up. There were
  none on 2026-12-14.
- `realIdsOfStored` (the route's): the candidates of every stored id in `in("id")` reads of 100, then the one whose
  segId is the stored id. A failed read → null for its ids, as a failed LIKE was. No LIKE fallback: an id whose item is
  gone would bring the 32 s back and still find nothing.
- The answer's shape and order are as before.

EXPLAIN ANALYZE of the new reads:
- the file's read: an Index Scan on `trending_items_pkey`, **0.135 ms**;
- 171 candidates for 57 stored ids: about **1 ms**.

**The same answers, on the live data** (`scripts/originals-lookup-parity.mts`, run by hand, read only, the real code):
- every agency file any run ever named: **376 files, 51 of them in today's runs**.
  - The new look-up gives 375 hits and OG1c's gives 375, with **0 differences**.
  - **0 files** fall outside the rule.
  - 1 file is found by neither: no item holds it.
- every stored id in any run's `params.originals`: **332**. The new read finds 332 and LIKE + segId finds 332, with
  **0 differences**.
- Over the whole table, one of the three stored-id candidates rebuilds the id for all 218,760 items.

**Not changed (a flag for the owner, separately).** 121,772 media elements (75,491 items) are stored on Adam's workers.dev
host under `o/trends/…`.
- OG1c's look-up never matched them, and `AGENCY_FILE_RE` does not take such URLs.
- OL1 keeps that exactly.

**Pins.** `npm run originals-lookup:golden` runs 39 checks.
- (a) The rules on the real shapes:
  - Telegram with and without `_s<k>`;
  - a handle with underscores;
  - `posts/<id>_<k>`, and a post id ending in `_<digits>`;
  - a shortcode with - and _;
  - TikTok digits and a dotted handle;
  - the null cases.
- (b) `originalsOfFiles` on a fake client that records every read:
  - 0 reads for a run with no agency file;
  - ONE read by id, no media scan, no LIKE;
  - each id once, including two pictures of one post and a file named on both hosts;
  - OG1c's check (another path → none; Adam's `o/…` copy → none; an item stored on the old host → found by its path);
  - the files' order;
  - 40 files → 80 candidates → one read;
  - an unknown layout → its media look-up alone plus one warning that names the layout and not the file or account;
  - a failed read → no throw.
- (c) `realIdsOfStored`:
  - the asked order, null for a gone one;
  - one read for 9 candidates;
  - 120 ids → reads of 100 + 20;
  - the route's 200 ids → 6 reads of ≤ 100;
  - a failed read → null, no throw.
- (d) The wiring:
  - the route uses it, with no LIKE and the same answer;
  - originalsServer has no LIKE, and the HOSTS line is the brand golden's allow line;
  - the run route still awaits the look-up before `createRun`.

A planted-bug run made the golden go red on all 15 plants.
