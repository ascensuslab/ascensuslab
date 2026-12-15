# PG-G1 · The Playground's catalogue: one small read, started with the page (2026-12-14)

**Why.** Walk 7 plan 6. The helper measured on www (read only, `b-results/playground-split.md`):
- Every read of the catalogue started as the page's code ended, 0.33–0.63 s after the first byte.
- The models panel was final 70–77 ms after the full catalogue landed: 1,132–1,398 ms after the first byte (median
  1,244).
- The catalogue (`GET /api/models?providers=all&all=1`) is 897 entries, 1.2 MB of JSON, 115 kB br. Alone, its TTFB is
  about 210 ms and its download about 107 ms. In the page, the download took 207–481 ms, sharing HTTP/1.1 with five
  other reads.
- The grid reads only a few fields of each entry (a recording Proxy over the real readers, below). Price tables are
  54 % of the bytes, and the grid shows one tier.
- The curated list (`?providers=all`, 27 kB) was a second GET read only for its ids' order. When it landed after the
  catalogue, the grid re-sorted.

Plan: `b-results/playground-models-plan.md`. The audit gave GO for options 1 + 2, with conditions (a)–(e).

**What.**
- `lib/models/gridShape.ts` (new, pure).
  - The grid's fields per kind:
    - media: `provider, id, name, kind, task, family, vendor, developer, coverUrl, added`, and `price.rows` cut to the
      cheapest priced tier;
    - chat: `provider, kind, id, modelId, name, vendor, context, vision, video, audio, structuredOutputs, free,
      released`, `pricing.prompt / completion` and `curated.note`;
    - GPU: the whole entry.
  - `gridEntryOf`, `gridAnswerOf` (+ `curatedIds`, `view`, `shape`).
  - `isGridAnswer`: this build's shape, every entry whole for its kind, the curated ids all strings.
- `GET /api/models`:
  - `&view=grid`, with `providers` only, answers `GridListAnswer`. The curated ids use the same filters.
  - Without `view`, every answer is byte for byte the old one.
  - `view` without `providers`, or any other value, gives 400.
  - Server-Timing on every form: `auth, prices, list, json, bytes`.
- The catalogue (`usePlaygroundData` `readCatalogGrid` / `useCatalogLists`, `Catalog.tsx`) makes ONE read, with
  `curatedIds` as the curated order.
  - If the answer fails `isGridAnswer` (another build's shape during a deploy, a refusal, a broken entry), the page
    reads the full list and the curated set side by side, as before. A tile never draws from a field it lacks.
  - Each answer that is not used logs ONE `console.warn` naming what failed (`gridAnswerFault`: the first broken
    entry's id, or the part), so a walk sees a fallback. The check is all or nothing, so one odd row would slow every
    load; the live prices pass it (below).
- The row builders' types (`catalogView` `rowOf` / `mediaRowOf` / `llmRowOf` / `gpuRowOf` / `catalogRows` /
  `priceOf` / `cheapestTier`, `families` `versionOfEntry`) now take the grid's entry types. A full entry still fits.
  A new field read in them fails tsc.
- `lib/early/playgroundEarly.ts` (new): `PLAYGROUND_EARLY_BOOT`, an async inline module in the root layout.
  - It runs on the path exactly `/playground` (a query is fine; `/playground/runs` and the model pages are not).
  - It starts three GETs, each in its own slot with its own keys: the grid, `/api/workflows` (the "used" counts, which
    move the used models to the top when they land) and `/api/models/favourites` (the Favourites section on top).
  - A slot is taken ONCE by the first read (taken mark first). The answer is under 10 s old and shape-checked;
    anything else means the normal read.
  - Sign-out drops all three slots, a ★ drops the favourites slot, and a preset save or delete drops the library slot.
  - The takers:
    - `readCatalogGrid`;
    - `getLibrary` (only without `nodes`);
    - `loadFavourites`, which now reads `MODEL_FAVOURITES_URL`.
- Not changed: the model page (its entry comes from the server page), the Studio's pickers, Settings › Models, the
  MCP, the stills read and the key balances.

**Live prices (read only, 2026-12-14 19:4xZ).** The 576 `model_prices` rows (select only) went through
`refreshPrices({ force, read })`. 536 rows are newer than the snapshot (12-12 04:14Z) and apply; prices as of 12-14
04:00Z. `gridAnswerOf` for all=1 then gives 897 entries and 109 curated ids, and `isGridAnswer` is true with no fault
(313 kB raw).

**Measured here (snapshot, the real code).**
- The grid answer is 305 kB raw, 28 kB gzip, 28 kB br at quality 4 (full: 1,202 / 116 / 105 kB).
- The rows from the grid's 897 entries equal the full rows under every context the golden gives.

**Checks.**
- `npm run playground-grid:golden` 52/52:
  - A: the default answers are byte for byte the old route's (10 queries, both forms); headers; Server-Timing order
    and bytes; 400s; 401.
  - B: the grid answer; the one tier = `cheapestTier`; at most one tier.
  - C: the rows, families, versions' order, every filter (each input, output and provider, used, JSON, free, a
    combination), 16 search words and the sections are equal, under 4 contexts (used counts + stills + curated order,
    pictures off, pictures on).
  - D: a recording Proxy over the full entries, run through every reader, reads only the grid's fields.
  - E: `isGridAnswer` refusals; `gridAnswerFault` names the first broken entry.
  - F: `readCatalogGrid`: early, GET, and the full-list fallback; one warning per unused answer, none for a clean one.
  - G: the boot under vm.
  - H: the take, the 10 s rule, the drops, the shape checks, the takers live (library, favourites, a ★'s drop) and
    the wiring; a bad early favourites answer (an error object) → one favourites GET, whose list is the state.
- Plants: `/mnt/project-files/audit-1207/wave4-1212/plants/plants-pg-g1.py`, 58/58 red.
- Unchanged and green: models 188, models-page 312, workflows-catalog 55, hardening 126, warm-routes 8, library-early
  69, feed-early 118, saved-early 106, character-early 105, profiles-early 105, history-ui 158, shell 147, shell-seed
  13, shell-seed-one 64, studio-open 80, trending-view 2435, mw-hops 24. team-golden has the same 1 red as main.

**After deploy** (held for a shared deploy, like CH4). The helper runs `cold-reads.cjs /playground 3 ".pg-main"
".pg-main"` and `pg-split.cjs` with `&view=grid`, checking:
- the reads start before the last JS;
- when the panel is final after the first byte (expected about −0.4 s from 1,244 ms);
- the last JS cost of three early reads on HTTP/1.1;
- Server-Timing;
- 0 errors.
